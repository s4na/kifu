package store

import (
	"strings"
	"time"

	"github.com/s4na/kifu/internal/activity"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

func Record(tx sqlite.Tx, a activity.Activity) error {
	// Demo fixtures are loaded outside user operations.
	if tx.Source == "" {
		return nil
	}
	if a.ItemID != 0 {
		if err := tx.QueryRow("SELECT kind,title FROM items WHERE id=?", a.ItemID).Scan(&a.Kind, &a.Title); err != nil {
			return err
		}
	}
	_, err := tx.Exec(`INSERT INTO activity(actor_id,created_at,source,action,item_id,kind,title,related_id,fields,from_status,to_status,reason)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`, tx.Actor, time.Now().UTC().Format(time.RFC3339Nano), tx.Source, a.Action, a.ItemID, a.Kind, a.Title, a.RelatedID, strings.Join(a.Fields, ","), a.FromStatus, a.ToStatus, a.Reason)
	return err
}
