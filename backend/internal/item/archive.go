package item

import (
	"time"

	"github.com/s4na/kifu/internal/activity"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

type Archive struct {
	ID       int64 `json:"id"`
	Archived bool  `json:"archived"`
}

func (s Service) Archive(a Archive) (Archive, error) {
	now := time.Now().UTC().Format(time.RFC3339Nano)
	return a, s.DB.Write(func(tx sqlite.Tx) error {
		var archived string
		if err := tx.QueryRow("SELECT coalesce(archived_at,'') FROM items WHERE id=?", a.ID).Scan(&archived); err != nil {
			return err
		}
		if a.Archived == (archived != "") {
			return nil
		}
		action := "restore"
		if a.Archived {
			action = "archive"
		}
		if _, err := tx.Exec("UPDATE items SET archived_at=CASE WHEN ? THEN ? END WHERE id=?", a.Archived, now, a.ID); err != nil {
			return err
		}
		return reversible(tx, activity.Activity{ItemID: a.ID, Action: action}, map[string]string{"archived_at": archived})
	})
}
