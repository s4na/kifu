package notification

import (
	"encoding/json"
	"time"

	"github.com/s4na/kifu/internal/persistence/sqlite"
)

// Store recipients at the time of the event, even when a group's membership
// later changes. The originating transaction owns the notification writes.
func Send(tx sqlite.Tx, kind string, itemID, relatedID int64, recipients ...string) error {
	if len(recipients) == 0 || len(recipients) == 1 && (recipients[0] == "" || recipients[0] == tx.Actor) {
		return nil
	}
	ids, err := json.Marshal(recipients)
	if err != nil {
		return err
	}
	_, err = tx.Exec(`INSERT INTO notifications(recipient_id,actor_id,item_id,kind,related_id,created_at)
 SELECT value,?,?,?,?,? FROM json_each(?) WHERE value<>'' AND value<>?`,
		tx.Actor, itemID, kind, relatedID, time.Now().UTC().Format(time.RFC3339Nano), string(ids), tx.Actor)
	return err
}
