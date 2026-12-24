package store

import (
	"context"
	"database/sql"
	"errors"
	"slices"
	"strconv"
	"strings"

	"github.com/s4na/kifu/internal/fractional"
	"github.com/s4na/kifu/internal/item"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

//declscope:shared // Ordering queries must agree on position ordering.
const positionSQL = `coalesce((SELECT position FROM item_orders
 WHERE scope=? AND item_id=items.id),printf('%019d5',items.id))`

type scopeReader interface {
	QueryRowContext(context.Context, string, ...any) *sql.Row
}

// Both browsing and writing must enforce the same private/team view access.
//
//declscope:shared // Ordering operations enforce the same scope limits.
func (s Repository) checkScope(ctx context.Context, db scopeReader, scope string) error {
	if scope == "issues" || scope == "sidebar" {
		return nil
	}
	kind, raw, _ := strings.Cut(scope, ":")
	id, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || id <= 0 || raw != strconv.FormatInt(id, 10) {
		return item.ErrInvalid
	}
	switch kind {
	case "scoped":
		var owner, team string
		err = db.QueryRowContext(ctx, "SELECT owner_id,team_id FROM scoped_views WHERE id=?", id).Scan(&owner, &team)
		if err == nil && s.DB.Actor != "" {
			if owner == s.DB.Actor {
				return nil
			}
			for _, group := range s.Directory.Teams {
				if team != "" && group.ID == team && slices.Contains(group.Members, s.DB.Actor) {
					return nil
				}
			}
		}
	case "project", "initiative", "view":
		var found int
		err = db.QueryRowContext(ctx, "SELECT 1 FROM items WHERE id=? AND kind=? AND archived_at IS NULL", id, kind).Scan(&found)
		if err == nil {
			return nil
		}
	}
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	return item.ErrInvalid
}

func (s Repository) Reorder(m item.Reorder) (item.Reorder, error) {
	err := s.DB.Write(func(tx sqlite.Tx) error {
		if err := s.checkScope(context.Background(), tx, m.Scope); err != nil {
			return err
		}
		where := "kind='issue'"
		args := []any{m.Scope, m.ID, m.Target}
		switch {
		case m.Scope == "sidebar":
			where = "kind IN ('initiative','project')"
		case strings.HasPrefix(m.Scope, "initiative:"):
			where = "kind='project' AND parent_id=?4"
			args = append(args, strings.TrimPrefix(m.Scope, "initiative:"))
		}
		// Read both keys under the write lock. Reject a stale drag if the
		// relative order was already reversed by another writer.
		var source, target string
		err := tx.QueryRow(`WITH pair AS (
   SELECT id,kind,`+positionSQL+` AS pos FROM items
   WHERE `+where+` AND archived_at IS NULL AND id IN (?2,?3)
  ) SELECT a.pos,b.pos FROM pair a JOIN pair b ON a.kind=b.kind
   WHERE a.id=?2 AND b.id=?3`, args...).Scan(&source, &target)
		if errors.Is(err, sql.ErrNoRows) {
			return item.ErrConflict
		}
		if err != nil {
			return err
		}
		if (source < target) != m.After {
			return item.ErrConflict
		}

		left, right, err := bounds(tx, m.Scope, target, m.After)
		if err != nil {
			return err
		}
		key, err := fractional.Between(left, right)
		if err != nil {
			return err
		}
		_, err = tx.Exec(`INSERT INTO item_orders(scope,item_id,position) VALUES(?,?,?)
   ON CONFLICT(scope,item_id) DO UPDATE SET position=excluded.position`, m.Scope, m.ID, key)
		return err
	})
	return m, err
}

// Find the nearest boundary using two indexed lookups. Reserve the default
// slots even after moves. This also covers hidden and archived items, and
// leaves room for the next ID when inserting after the last row.
func bounds(tx sqlite.Tx, scope, target string, after bool) (string, string, error) {
	var neighbor string
	if after {
		err := tx.QueryRow(`SELECT min(bound) FROM (
   SELECT min(position) AS bound FROM item_orders WHERE scope=?1 AND position>?2
   UNION ALL SELECT min(printf('%019d5',id)) FROM items WHERE printf('%019d5',id)>?2
   UNION ALL SELECT printf('%019d9',max(id)) FROM items
  )`, scope, target).Scan(&neighbor)
		return target, neighbor, err
	}
	err := tx.QueryRow(`SELECT coalesce(max(bound),'') FROM (
  SELECT max(position) AS bound FROM item_orders WHERE scope=?1 AND position<?2
  UNION ALL SELECT max(printf('%019d5',id)) FROM items WHERE printf('%019d5',id)<?2
 )`, scope, target).Scan(&neighbor)
	return neighbor, target, err
}
