package calendar

import (
	"database/sql"
	"errors"

	"github.com/s4na/kifu/internal/recurrence"
)

type PreviewRequest struct {
	ID         int64  `json:"id,omitempty"`
	Due        string `json:"due"`
	Recurrence string `json:"recurrence"`
}

type Preview struct {
	Dates   []string `json:"dates"`
	Warning string   `json:"warning,omitempty"`
}

type queryer interface{ QueryRow(string, ...any) *sql.Row }

func Upcoming(q queryer, req PreviewRequest, count int) ([]recurrence.Occurrence, error) {
	rule, err := recurrence.ParseRule(req.Recurrence)
	if err != nil {
		return nil, err
	}
	c := recurrence.StandardCalendar()
	if rule.CalendarID != 0 {
		c, err = scanCalendar(q.QueryRow("SELECT id,version,settings FROM calendars WHERE id=?", rule.CalendarID))
		if errors.Is(err, sql.ErrNoRows) {
			return nil, errors.New("営業日カレンダーが見つかりません")
		}
		if err != nil {
			return nil, err
		}
	}
	first := recurrence.Occurrence{Due: req.Due}
	if req.ID != 0 {
		var original string
		err = q.QueryRow("SELECT nominal,monthly_day,rule FROM issue_occurrences WHERE next_id=? AND next_due=?", req.ID, req.Due).Scan(&first.Nominal, &first.MonthlyDay, &original)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return nil, err
		}
		if err == nil {
			// A new end date or calendar must not lose the original month or leap day.
			old, parseErr := recurrence.ParseRule(original)
			if parseErr != nil {
				return nil, parseErr
			}
			old.Until, old.Adjust, old.CalendarID = rule.Until, rule.Adjust, rule.CalendarID
			if old != rule {
				first = recurrence.Occurrence{Due: req.Due}
			}
		}
	}
	return rule.Upcoming(first, c, count)
}

func (s Service) PreviewRecurrence(req PreviewRequest) (Preview, error) {
	out := Preview{Dates: []string{}}
	dates, err := Upcoming(s.DB, req, 5)
	if err != nil {
		if len(dates) == 0 {
			return out, err
		}
		out.Warning = err.Error()
	}
	for _, d := range dates {
		out.Dates = append(out.Dates, d.Due)
	}
	return out, nil
}
