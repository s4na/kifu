package item

import (
	"github.com/s4na/kifu/internal/calendar"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

// The board and full editor share this transaction. A later edit or undo
// of the original must not overwrite work already started on its successor.
func (s Service) repeatIssue(tx sqlite.Tx, id int64) error {
	rows, err := tx.Query("SELECT body,related_urls,"+summaryColumns+` FROM items
 WHERE id=? AND archived_at IS NULL AND NOT EXISTS (SELECT 1 FROM issue_occurrences WHERE previous_id=items.id)`, id)
	if err != nil {
		return err
	}
	items, err := readItems(rows, listQuery{})
	if err != nil || len(items) == 0 {
		return err
	}
	i := items[0]
	seq, err := calendar.Upcoming(tx, calendar.PreviewRequest{ID: id, Due: i.Due, Recurrence: i.Recurrence}, 1)
	if err != nil || len(seq) == 0 {
		return err
	}
	date := seq[0]
	for n := range i.Assignments {
		i.Assignments[n].ActualHours = 0
	}
	for n := range i.Todos {
		i.Todos[n].Done = false
	}
	next, err := s.persist(tx, Item{
		Kind: "issue", Status: "todo", Title: i.Title, Parent: i.Parent, CreatedAt: i.CompletedAt,
		Priority: i.Priority, Recurrence: i.Recurrence, Due: date.Due,
		Assignments: i.Assignments, Body: i.Body, Tags: i.Tags, RelatedURLs: i.RelatedURLs, Todos: i.Todos,
	}, true)
	if err != nil {
		return err
	}
	_, err = tx.Exec(`INSERT INTO issue_occurrences(previous_id,next_id,next_due,monthly_day,nominal,rule) VALUES(?,?,?,?,?,?)`, id, next.ID, date.Due, date.MonthlyDay, date.Nominal, i.Recurrence)
	return err
}
