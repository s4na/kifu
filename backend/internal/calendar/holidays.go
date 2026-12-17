package calendar

import (
	"time"

	holiday "github.com/holiday-jp/holiday_jp-go"
	"github.com/s4na/kifu/internal/recurrence"
)

type HolidayQuery struct {
	Year int `json:"year"`
}

type Holiday struct {
	Date string `json:"date"`
	Name string `json:"name"`
}

// Use the same holiday data as the recurrence calculator, including substitute holidays.
func (Service) JapaneseHolidays(q HolidayQuery) ([]Holiday, error) {
	if err := recurrence.CheckHolidayYear(q.Year); err != nil {
		return nil, err
	}
	days := []Holiday{}
	for d := time.Date(q.Year, 1, 1, 0, 0, 0, 0, time.UTC); d.Year() == q.Year; d = d.AddDate(0, 0, 1) {
		if name, err := holiday.HolidayName(d); err == nil {
			days = append(days, Holiday{Date: d.Format(time.DateOnly), Name: name})
		}
	}
	return days, nil
}
