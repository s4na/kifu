package issue

import (
	"errors"
	"time"
)

// NextDue advances one period from the agreed due date, regardless of when
// the work was completed. A short month never changes the original day.
func NextDue(due, recurrence string, monthlyDay int) (string, int, error) {
	d, err := time.Parse(time.DateOnly, due)
	if err != nil {
		return "", 0, errors.New("繰り返すイシューには期限を指定してください")
	}
	switch recurrence {
	case "daily":
		d = d.AddDate(0, 0, 1)
	case "weekdays":
		d = d.AddDate(0, 0, 1)
		for d.Weekday() == time.Saturday || d.Weekday() == time.Sunday {
			d = d.AddDate(0, 0, 1)
		}
	case "weekly":
		d = d.AddDate(0, 0, 7)
	case "monthly":
		if monthlyDay == 0 {
			monthlyDay = d.Day()
		}
		last := time.Date(d.Year(), d.Month()+2, 0, 0, 0, 0, 0, time.UTC)
		d = time.Date(last.Year(), last.Month(), min(monthlyDay, last.Day()), 0, 0, 0, 0, time.UTC)
	default:
		return "", 0, errors.New("繰り返しの間隔を確認してください")
	}
	if d.Year() > 9999 {
		return "", 0, errors.New("次の期限が指定できる範囲を超えます")
	}
	if recurrence != "monthly" {
		monthlyDay = 0
	}
	return d.Format(time.DateOnly), monthlyDay, nil
}
