package store

import (
	"database/sql"
	"encoding/json"
	"errors"
	"slices"

	"time"

	"github.com/s4na/kifu/internal/activity"
	"github.com/s4na/kifu/internal/item"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

func (s Repository) Undo(req item.UndoRequest) (item.UndoRequest, error) {
	err := s.DB.Write(func(tx sqlite.Tx) error {
		var i item.Item
		var raw, action string
		err := tx.QueryRow(`SELECT i.id,i.kind,i.version,i.status,u.previous,a.action FROM item_undo u
 JOIN items i ON i.id=u.item_id AND i.version=u.version JOIN activity a ON a.id=u.activity_id
 WHERE u.activity_id=?`, req.ID).Scan(&i.ID, &i.Kind, &i.Version, &i.Status, &raw, &action)
		if errors.Is(err, sql.ErrNoRows) {
			return item.ErrUndoUnavailable
		}
		if err != nil {
			return err
		}
		var old map[string]string
		if err := json.Unmarshal([]byte(raw), &old); err != nil {
			return err
		}
		now := time.Now()
		plan, err := item.PrepareUndo(i, action, old, now)
		if err != nil {
			return err
		}
		if err := applyUndo(tx, plan, now); err != nil {
			return err
		}
		if _, err := tx.Exec("DELETE FROM item_undo WHERE item_id=?", i.ID); err != nil {
			return err
		}
		event := activity.Activity{Action: "undo", ItemID: i.ID, RelatedID: req.ID, FromStatus: plan.FromStatus, ToStatus: plan.ToStatus}
		return recordChange(tx, event, plan.EnteredArchive)
	})
	return req, err
}

func applyUndo(tx sqlite.Tx, plan item.UndoPlan, now time.Time) error {
	i := plan.Item
	if plan.ArchiveOnly {
		_, err := tx.Exec("UPDATE items SET archived_at=nullif(?,''),archive_reason=?,version=version+1 WHERE id=?", i.Archived, i.ArchiveReason, i.ID)
		return err
	}
	// SaveAt validates parents and cycles without recording another activity.
	if _, err := SaveAt(tx.Tx, i, now); err != nil {
		return err
	}
	if _, err := tx.Exec("UPDATE items SET completed_at=nullif(?,'') WHERE id=?", i.CompletedAt, i.ID); err != nil {
		return err
	}
	if plan.Position == nil {
		return nil
	}
	ids, err := column(tx, i.Kind, i.Status, i.ID)
	if err != nil {
		return err
	}
	return renumber(tx, slices.Insert(ids, min(*plan.Position, len(ids)), i.ID))
}
