package store

import (
	"database/sql"
	"encoding/json"
	"errors"
	"time"

	"github.com/s4na/kifu/internal/item"
)

func (s Items) Save(i item.Item) (item.Item, error) {
	tx, err := s.db.Begin()
	if err != nil {
		return item.Item{}, err
	}
	defer tx.Rollback()
	saved, err := saveItem(tx, i, time.Now().UTC())
	if err != nil {
		return item.Item{}, err
	}
	return saved, tx.Commit()
}

func saveItem(tx *sql.Tx, i item.Item, at time.Time) (item.Item, error) {
	i, err := item.Normalize(i)
	if err != nil {
		return item.Item{}, err
	}
	if err := checkParent(tx, i); err != nil {
		return item.Item{}, err
	}
	todos := "[]"
	if len(i.Todos) > 0 {
		encoded, err := json.Marshal(i.Todos)
		if err != nil {
			return item.Item{}, err
		}
		todos = string(encoded)
	}
	now := at.UTC().Format(time.RFC3339Nano)
	if i.ID == 0 {
		i.BoardOrder = 0
		i.Archived, i.CreatedAt, i.CompletedAt = "", "", ""
		if i.Kind == "issue" {
			i.CreatedAt = now
			if i.Status == "done" {
				i.CompletedAt = now
			}
		}
		err = tx.QueryRow(`INSERT INTO items(body,todos,kind,title,parent_id,status,due,mode,query,created_at,completed_at)
 VALUES(?,?,?,?,?,?,?,?,?,nullif(?,''),nullif(?,'')) RETURNING id`, i.Body, todos, i.Kind, i.Title, i.Parent, i.Status, i.Due, i.Mode, i.Query, i.CreatedAt, i.CompletedAt).Scan(&i.ID)
	} else {
		err = tx.QueryRow(`UPDATE items SET title=?,parent_id=?,status=?,due=?,mode=?,query=?,body=?,todos=?,board_order=CASE WHEN status=? THEN board_order END,
 completed_at=CASE WHEN ?!='done' THEN NULL WHEN status='done' THEN completed_at ELSE ? END
 WHERE id=? AND kind=? RETURNING coalesce(board_order,0),coalesce(archived_at,''),coalesce(created_at,''),coalesce(completed_at,'')`,
			i.Title, i.Parent, i.Status, i.Due, i.Mode, i.Query, i.Body, todos, i.Status, i.Status, now, i.ID, i.Kind).Scan(&i.BoardOrder, &i.Archived, &i.CreatedAt, &i.CompletedAt)
	}
	if err != nil {
		return item.Item{}, err
	}
	if i.Kind == "issue" {
		if _, err := tx.Exec("DELETE FROM issue_tags WHERE issue_id=?", i.ID); err != nil {
			return item.Item{}, err
		}
		for _, tag := range i.Tags {
			if _, err := tx.Exec("INSERT INTO issue_tags(issue_id,tag) VALUES(?,?)", i.ID, tag); err != nil {
				return item.Item{}, err
			}
		}
	}
	return i, nil
}

func (s Items) Archive(a item.Archive) (item.Archive, error) {
	err := s.db.QueryRow("UPDATE items SET archived_at=CASE WHEN ? THEN coalesce(archived_at,?) END WHERE id=? RETURNING id", a.Archived, time.Now().UTC().Format(time.RFC3339Nano), a.ID).Scan(&a.ID)
	return a, err
}

func checkParent(tx *sql.Tx, i item.Item) error {
	for p := i.Parent; p != 0; {
		if p == i.ID {
			return errors.New("親子関係が循環します")
		}
		var kind string
		var next int64
		if err := tx.QueryRow("SELECT kind,parent_id FROM items WHERE id=?", p).Scan(&kind, &next); err != nil {
			return err
		}
		if p == i.Parent && !item.AllowsParent(i.Kind, kind) {
			return item.ErrInvalid
		}
		p = next
	}
	return nil
}
