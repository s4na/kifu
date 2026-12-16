package calendar

import (
	"encoding/json"

	"github.com/s4na/kifu/internal/persistence/sqlite"
	"github.com/s4na/kifu/internal/recurrence"
)

type Service struct{ DB sqlite.DB }

type CalendarQuery struct{}

type Calendars struct {
	Calendars []recurrence.Calendar `json:"calendars"`
}

func scanCalendar(row interface{ Scan(...any) error }) (recurrence.Calendar, error) {
	var c recurrence.Calendar
	var data string
	var id, version int64
	if err := row.Scan(&id, &version, &data); err != nil {
		return c, err
	}
	err := json.Unmarshal([]byte(data), &c)
	c.ID, c.Version = id, version
	return c, err
}

func (s Service) ListCalendars(CalendarQuery) (Calendars, error) {
	out := Calendars{Calendars: []recurrence.Calendar{recurrence.StandardCalendar()}}
	rows, err := s.DB.Query("SELECT id,version,settings FROM calendars ORDER BY name")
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
