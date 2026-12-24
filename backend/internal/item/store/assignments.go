package store

import (
	"encoding/json"
	"slices"

	"github.com/s4na/kifu/internal/issue"
	notificationstore "github.com/s4na/kifu/internal/notification/store"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

//declscope:shared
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
	var recipients []string
	for _, row := range current {
		if !slices.ContainsFunc(old, func(p issue.Assignment) bool { return p.User == row.User }) && s.Directory.Has(row.User) {
			recipients = append(recipients, row.User)
		}
	}
	return notificationstore.Send(tx, "assignment", itemID, 0, recipients...)
}
