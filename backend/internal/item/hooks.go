package item

import (
	"log"

	"github.com/s4na/kifu/internal/activity"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

type IssueUpdated struct {
	EnteredArchive bool     `json:"entered_archive,omitempty"`
	Action         string   `json:"action"`
	Source         string   `json:"source"`
	Fields         []string `json:"fields,omitempty"`
	FromStatus     string   `json:"from_status,omitempty"`
	ToStatus       string   `json:"to_status,omitempty"`
	Issue          Item     `json:"issue"`
}

func recordChange(tx sqlite.Tx, a activity.Activity, enteredArchive bool) error {
	if err := activity.Record(tx, a); err != nil {
		return err
	}
	if tx.Emit == nil || a.Action == "create" {
		return nil
	}

	// Capture this version before another writer can change the issue.
	rows, err := tx.Query("SELECT body,related_urls,"+summaryColumns+" FROM items WHERE id=? AND kind='issue'", a.ItemID)
	if err != nil {
		log.Printf("issue-updated: %v", err)
		return nil
	}
	items, err := readItems(rows, listQuery{})
	if err != nil {
		log.Printf("issue-updated: %v", err)
		return nil
	}
	if len(items) == 1 {
		tx.Emit(IssueUpdated{
			Action: a.Action, Source: tx.Source, Fields: a.Fields, Issue: items[0],
			FromStatus: a.FromStatus, ToStatus: a.ToStatus, EnteredArchive: enteredArchive,
		})
	}
	return nil
}
