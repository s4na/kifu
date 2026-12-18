package item

import (
	"time"

	"github.com/s4na/kifu/internal/activity"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

type Archive struct {
	Reason   string `json:"reason,omitempty"`
	ID       int64  `json:"id"`
	Archived bool   `json:"archived"`
}

func (s Service) Archive(a Archive) (Archive, error) {
	now := time.Now().UTC().Format(time.RFC3339Nano)
	return a, s.DB.Write(func(tx sqlite.Tx) error {
		var archived, reason string
		if err := tx.QueryRow("SELECT coalesce(archived_at,''),archive_reason FROM items WHERE id=?", a.ID).Scan(&archived, &reason); err != nil {
			return err
		}
		if a.Archived == (archived != "") {
			return nil
		}
		action := "restore"
		if a.Archived {
			action = "archive"
		} else {
			a.Reason = ""
		}
		if _, err := tx.Exec("UPDATE items SET archived_at=CASE WHEN ? THEN ? END,archive_reason=? WHERE id=?", a.Archived, now, a.Reason, a.ID); err != nil {
			return err
		}
		return reversible(tx, activity.Activity{ItemID: a.ID, Action: action, Reason: a.Reason}, map[string]string{"archived_at": archived, "archive_reason": reason})
	})
}
