package store

import (
	"github.com/s4na/kifu/internal/calendar"
	calendarstore "github.com/s4na/kifu/internal/calendar/store"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

// The board and full editor share this transaction. A later edit or undo
// of the original must not overwrite work already started on its successor.
//
//declscope:shared // Completion paths schedule the next occurrence consistently.
func (s Repository) repeatIssue(tx sqlite.Tx, id int64) error {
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
	seq, err := calendarstore.Upcoming(tx, calendar.PreviewRequest{ID: id, Due: i.Due, Recurrence: i.Recurrence}, 1)
	if err != nil || len(seq) == 0 {
		return err
	}
	date := seq[0]
	next, err := s.persist(tx, i.Successor(date.Due), true)
	if err != nil {
		return err
	}
	_, err = tx.Exec(`INSERT INTO issue_occurrences(previous_id,next_id,next_due,monthly_day,nominal,rule) VALUES(?,?,?,?,?,?)`, id, next.ID, date.Due, date.MonthlyDay, date.Nominal, i.Recurrence)
	return err
}
