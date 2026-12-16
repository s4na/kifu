package sqlite

import (
	"database/sql"
	"encoding/json"
	"errors"
	"strings"

	"github.com/s4na/kifu/internal/domain/issue"
)

func scanCalendar(row interface{ Scan(...any) error }) (issue.Calendar, error) {
	var c issue.Calendar
	var data string
	var id, version int64
	if err := row.Scan(&id, &version, &data); err != nil {
		return c, err
	}
	err := json.Unmarshal([]byte(data), &c)
	c.ID, c.Version = id, version
	return c, err
}

func (s DB) ListCalendars(issue.CalendarQuery) (issue.Calendars, error) {
	out := issue.Calendars{Calendars: []issue.Calendar{issue.StandardCalendar()}}
	rows, err := s.db.Query("SELECT id,version,settings FROM calendars ORDER BY name")
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		c, err := scanCalendar(rows)
		if err != nil {
			return out, err
		}
		out.Calendars = append(out.Calendars, c)
	}
	return out, rows.Err()
}

func (s DB) SaveCalendar(c issue.Calendar) (issue.Calendar, error) {
	c.Name = strings.TrimSpace(c.Name)
	if err := c.Validate(); err != nil {
		return c, err
	}
	if c.Name == issue.StandardCalendar().Name || (c.ID == 0) != (c.Version == 0) {
		return c, errors.New("標準は変更できません。別の名前で追加してください")
	}
	data, err := json.Marshal(c)
	if err != nil {
		return c, err
	}
	err = s.write(func(tx writer) error {
		var used bool
		if err := tx.QueryRow("SELECT EXISTS(SELECT 1 FROM calendars WHERE name=? AND id<>?)", c.Name, c.ID).Scan(&used); err != nil {
			return err
		}
		if used {
			return errors.New("同じ名前のカレンダーがあります")
		}
		if c.ID == 0 {
			return tx.QueryRow("INSERT INTO calendars(name,settings) VALUES(?,?) RETURNING id,version", c.Name, string(data)).Scan(&c.ID, &c.Version)
		}
		return updateError(tx.QueryRow("UPDATE calendars SET name=?,settings=?,version=version+1 WHERE id=? AND version=? RETURNING version", c.Name, string(data), c.ID, c.Version).Scan(&c.Version))
	})
	return c, err
}

type queryer interface{ QueryRow(string, ...any) *sql.Row }

func upcoming(q queryer, req issue.PreviewRequest, count int) ([]issue.Occurrence, error) {
	rule, err := issue.ParseRule(req.Recurrence)
	if err != nil {
		return nil, err
	}
	c := issue.StandardCalendar()
	if rule.CalendarID != 0 {
		c, err = scanCalendar(q.QueryRow("SELECT id,version,settings FROM calendars WHERE id=?", rule.CalendarID))
		if errors.Is(err, sql.ErrNoRows) {
			return nil, errors.New("営業日カレンダーが見つかりません")
		}
		if err != nil {
			return nil, err
		}
	}
	first := issue.Occurrence{Due: req.Due}
	if req.ID != 0 {
		var original string
		err = q.QueryRow("SELECT nominal,monthly_day,rule FROM issue_occurrences WHERE next_id=? AND next_due=?", req.ID, req.Due).Scan(&first.Nominal, &first.MonthlyDay, &original)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return nil, err
		}
		if err == nil {
			// A new end date or calendar must not lose the original month or leap day.
			old, parseErr := issue.ParseRule(original)
			if parseErr != nil {
				return nil, parseErr
			}
			old.Until, old.Adjust, old.CalendarID = rule.Until, rule.Adjust, rule.CalendarID
			if old != rule {
				first = issue.Occurrence{Due: req.Due}
			}
		}
	}
	return rule.Upcoming(first, c, count)
}

func (s DB) PreviewRecurrence(req issue.PreviewRequest) (issue.Preview, error) {
	out := issue.Preview{Dates: []string{}}
	dates, err := upcoming(s.db, req, 5)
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
