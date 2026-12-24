package calendar

import "github.com/s4na/kifu/internal/recurrence"

type CalendarQuery struct{}

type Calendars struct {
	Calendars []recurrence.Calendar `json:"calendars"`
}
