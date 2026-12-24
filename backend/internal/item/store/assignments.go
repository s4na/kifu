package store

import (
	"encoding/json"

	"github.com/s4na/kifu/internal/issue"
	"github.com/s4na/kifu/internal/item"
	notificationstore "github.com/s4na/kifu/internal/notification/store"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

//declscope:shared // Item writes enqueue assignment notifications transactionally.
func (s Repository) notifyAssignments(tx sqlite.Tx, itemID int64, current []issue.Assignment, previous string) error {
	if len(current) == 0 || len(s.Directory.Users) == 0 {
		return nil
	}
	var old []issue.Assignment
	if previous != "" {
		if err := json.Unmarshal([]byte(previous), &old); err != nil {
			return err
		}
	}
	recipients := item.NewAssignees(current, old, s.Directory)
	return notificationstore.Send(tx, "assignment", itemID, 0, recipients...)
}
