package store

import (
	"log"

	"github.com/s4na/kifu/internal/activity"
	activitystore "github.com/s4na/kifu/internal/activity/store"
	"github.com/s4na/kifu/internal/item"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

//declscope:shared // Item mutations record history and trigger hooks consistently.
func recordChange(tx sqlite.Tx, a activity.Activity, enteredArchive bool) error {
	if err := activitystore.Record(tx, a); err != nil {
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
		tx.Emit(item.IssueUpdated{
			Action: a.Action, Source: tx.Source, Fields: a.Fields, Issue: items[0],
			FromStatus: a.FromStatus, ToStatus: a.ToStatus, EnteredArchive: enteredArchive,
		})
	}
	return nil
}
