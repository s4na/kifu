package calendar

import "github.com/s4na/kifu/internal/recurrence"

type Store interface {
	ListCalendars(CalendarQuery) (Calendars, error)
	SaveCalendar(c recurrence.Calendar) (recurrence.Calendar, error)
	Upcoming(req PreviewRequest, count int) ([]recurrence.Occurrence, error)
}

type Service struct {
	//declscope:shared // Operations in the calendar slice share one injected store.
	store Store
}

func New(store Store) Service { return Service{store: store} }

func (s Service) ListCalendars(q CalendarQuery) (Calendars, error) { return s.store.ListCalendars(q) }
