package issue

import (
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	holiday "github.com/holiday-jp/holiday_jp-go"
)

// Calendar 0 is built in. Exceptions use ISO dates or inclusive start..end ranges.
type Calendar struct {
	ID       int64    `json:"id"`
	Version  int64    `json:"version"`
	Name     string   `json:"name"`
	Closed   string   `json:"closed"`
	Japan    bool     `json:"japan"`
	Holidays []string `json:"holidays"`
	Open     []string `json:"open"`
}

func StandardCalendar() Calendar {
	return Calendar{Name: "標準", Closed: "06", Japan: true, Holidays: []string{}, Open: []string{}}
}

type businessDays struct {
	calendar   Calendar
	exceptions map[string]bool
}

func (c Calendar) compile() (businessDays, error) {
	b := businessDays{c, map[string]bool{}}
	if c.ID < 0 || c.Version < 0 || strings.TrimSpace(c.Name) == "" || utf8.RuneCountInString(c.Name) > 80 || !validWeekdays(c.Closed) || len(c.Closed) == 7 {
		return b, errors.New("カレンダー名と定休日を確認してください。週に1日は営業日が必要です")
	}
	for n, list := range [][]string{c.Holidays, c.Open} {
		for _, span := range list {
			start, end, ok := strings.Cut(span, "..")
			if !ok {
				end = start
			}
			d, err := time.Parse(time.DateOnly, start)
			last, e := time.Parse(time.DateOnly, end)
			if err != nil || e != nil || d.After(last) {
				return b, errors.New("日付は 2027-01-02 または 2027-01-02..2027-01-05 の形式で入力してください")
			}
			for ; !d.After(last); d = d.AddDate(0, 0, 1) {
				key := d.Format(time.DateOnly)
				if _, ok := b.exceptions[key]; ok || len(b.exceptions) >= 3660 {
					return b, errors.New("例外日の重複をなくし、合計3660日以内にしてください")
				}
				b.exceptions[key] = n == 1
			}
		}
	}
	return b, nil
}

func (c Calendar) Validate() error { _, err := c.compile(); return err }

func validWeekdays(s string) bool {
	for i, d := range s {
		if d < '0' || d > '6' || strings.ContainsRune(s[:i], d) {
			return false
		}
	}
	return true
}

func (b businessDays) working(d time.Time) (bool, error) {
	if v, ok := b.exceptions[d.Format(time.DateOnly)]; ok {
		return v, nil
	}
	if strings.ContainsRune(b.calendar.Closed, '0'+rune(d.Weekday())) {
		return false, nil
	}
	if !b.calendar.Japan {
		return true, nil
	}
	if d.Year() < 1970 || d.Year() > 2050 {
		return false, errors.New("日本の祝日データは1970年〜2050年に対応しています")
	}
	return !holiday.IsHoliday(d), nil
}

type CalendarQuery struct{}
type Calendars struct {
	Calendars []Calendar `json:"calendars"`
}
type PreviewRequest struct {
	ID         int64  `json:"id,omitempty"`
	Due        string `json:"due"`
	Recurrence string `json:"recurrence"`
}
type Preview struct {
	Dates   []string `json:"dates"`
	Warning string   `json:"warning,omitempty"`
}

type CalendarRepository interface {
	ListCalendars(CalendarQuery) (Calendars, error)
	SaveCalendar(Calendar) (Calendar, error)
	PreviewRecurrence(PreviewRequest) (Preview, error)
}
