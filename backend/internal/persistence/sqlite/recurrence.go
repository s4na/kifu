package sqlite

import (
	"github.com/s4na/kifu/internal/domain/issue"
	"github.com/s4na/kifu/internal/domain/item"
)

// The board and full editor share this transaction. A later edit or undo
// of the original must not overwrite work already started on its successor.
func (tx writer) repeatIssue(id int64) error {
	rows, err := tx.Query("SELECT body,related_urls,"+summaryColumns+` FROM items
 WHERE id=? AND archived_at IS NULL AND NOT EXISTS (SELECT 1 FROM issue_occurrences WHERE previous_id=items.id)`, id)
	if err != nil {
		return err
	}
	items, err := readItems(rows, item.Search{})
	if err != nil || len(items) == 0 {
		return err
	}
	i := items[0]
	var day int
	if i.Recurrence == "monthly" {
		// Editing the proposed due date starts a new monthly anchor.
		if err := tx.QueryRow(`SELECT coalesce((SELECT monthly_day FROM issue_occurrences WHERE next_id=? AND next_due=?),0)`, id, i.Due).Scan(&day); err != nil {
			return err
		}
	}
	due, day, err := issue.NextDue(i.Due, i.Recurrence, day)
	if err != nil {
		return err
	}
	for n := range i.Todos {
		i.Todos[n].Done = false
	}
	next, err := tx.Persist(item.Item{
		Kind: "issue", Status: "todo", Title: i.Title, Parent: i.Parent, CreatedAt: i.CompletedAt,
		Priority: i.Priority, Recurrence: i.Recurrence, Due: due,
		Assignments: i.Assignments, Body: i.Body, Tags: i.Tags, RelatedURLs: i.RelatedURLs, Todos: i.Todos,
	})
	if err != nil {
		return err
	}
	_, err = tx.Exec(`INSERT INTO issue_occurrences(previous_id,next_id,next_due,monthly_day) VALUES(?,?,?,?)`, id, next.ID, due, day)
	return err
}
