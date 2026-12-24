package recurrence

import (
	"errors"
	"strings"
	"time"
)

type Occurrence struct {
	Due        string
	Nominal    string
	MonthlyDay int
}

func NextDue(due, recurrence string, monthlyDay int) (string, int, error) {
	r, err := ParseRule(recurrence)
	if err != nil {
		return "", 0, err
	}
	seq, err := r.Upcoming(Occurrence{Due: due, MonthlyDay: monthlyDay}, StandardCalendar(), 1)
	if err != nil || len(seq) == 0 {
		return "", 0, err
	}
	return seq[0].Due, seq[0].MonthlyDay, nil
}

// Advance the unadjusted date even when a holiday moved the actual deadline
// across a month boundary. Colliding adjusted dates produce just one task.
func (r Rule) Upcoming(current Occurrence, c Calendar, count int) ([]Occurrence, error) {
	b, err := c.compile()
	if err != nil {
		return nil, err
	}
	if current.Nominal == "" {
		current.Nominal = current.Due
	}
	base, err := time.Parse(time.DateOnly, current.Nominal)
	if _, e := time.Parse(time.DateOnly, current.Due); err != nil || e != nil {
		return nil, errors.New("繰り返すイシューには期限を指定してください")
	}
	result := []Occurrence{}
	if (r.unit == "monthly" || r.unit == "yearly") && current.MonthlyDay == 0 {
		current.MonthlyDay = base.Day()
	}
	// Reuse the next open date when many candidates fall in one closure.
	var nextOpen time.Time
	for attempts := 0; attempts < 5000; attempts++ {
		if r.Until != "" && current.Due >= r.Until {
			return result, nil
		}
		var exists bool
		base, exists, err = r.advance(base, current.MonthlyDay, b)
		if err != nil {
			return result, err
		}
		if base.Year() > 9999 {
			return result, errors.New("次の期限が指定できる範囲を超えます")
		}
		nominal := base.Format(time.DateOnly)
		if r.Until != "" && nominal > r.Until {
			return result, nil
		}
		if !exists {
			continue
		}
		actual := base
		if base.Before(nextOpen) {
			continue
		}
		if r.Adjust != "" {
			ok, e := b.working(base)
			if e != nil {
				return result, e
			}
			if !ok {
				if r.Adjust == "skip" {
					continue
				}
				if r.Adjust == "previous" {
					actual, err = b.move(base, -1)
					// Every later candidate in this same closure has the same deadline.
					if err == nil {
						nextOpen, _ = b.move(base, 1)
					}
				} else {
					actual, err = b.move(base, 1)
					nextOpen = actual
				}
				if err != nil {
					return result, err
				}
			}
		}
		if actual.Year() > 9999 || actual.Year() < 1 {
			return result, errRule
		}
		due := actual.Format(time.DateOnly)
		if due <= current.Due {
			continue
		}
		if r.Until != "" && due > r.Until {
			return result, nil
		}
		current = Occurrence{due, nominal, current.MonthlyDay}
		result = append(result, current)
		if len(result) == count {
			return result, nil
		}
	}
	return result, errors.New("次の期限が見つかりません。営業日と繰り返し条件を確認してください")
}

func (b businessDays) move(d time.Time, n int) (time.Time, error) {
	step := 1
	if n < 0 {
		step = -1
	}
	for n != 0 {
		d = d.AddDate(0, 0, step)
		ok, err := b.working(d)
		if err != nil {
			return d, err
		}
		if ok {
			n -= step
		}
	}
	return d, nil
}

func (r Rule) advance(d time.Time, day int, b businessDays) (time.Time, bool, error) {
	switch r.unit {
	case "daily":
		return d.AddDate(0, 0, r.interval), true, nil
	case "business":
		next, err := b.move(d, r.interval)
		return next, true, err
	case "weekdays":
		d = d.AddDate(0, 0, 1)
		for d.Weekday() == time.Saturday || d.Weekday() == time.Sunday {
			d = d.AddDate(0, 0, 1)
		}
		return d, true, nil
	case "weekly":
		if r.days == "" {
			return d.AddDate(0, 0, 7*r.interval), true, nil
		}
		for {
			d = d.AddDate(0, 0, 1)
			if d.Weekday() == time.Monday {
				d = d.AddDate(0, 0, 7*(r.interval-1))
			}
			if strings.ContainsRune(r.days, '0'+rune(d.Weekday())) {
				return d, true, nil
			}
		}
	}
	y, m, _ := d.Date()
	if r.unit == "yearly" {
		y += r.interval
		if r.month != 0 {
			m = time.Month(r.month)
		}
	} else {
		m += time.Month(r.interval)
	}
	first := time.Date(y, m, 1, 0, 0, 0, 0, time.UTC)
	last := first.AddDate(0, 1, -1)
	if r.business != 0 {
		start, step := first, 1
		if r.business < 0 {
			start, step = last, -1
		}
		for left := r.business; start.Month() == first.Month(); start = start.AddDate(0, 0, step) {
			ok, err := b.working(start)
			if err != nil {
				return first, false, err
			}
			if ok {
				left -= step
				if left == 0 {
					return start, true, nil
				}
			}
		}
		return first, false, nil
	}
	if r.ordinal == -1 {
		return last.AddDate(0, 0, -int((last.Weekday()-r.weekday+7)%7)), true, nil
	}
	if r.ordinal > 0 {
		day = 1 + int((r.weekday-first.Weekday()+7)%7) + 7*(r.ordinal-1)
		if day > last.Day() {
			return first, false, nil
		}
	} else if r.day > 0 {
		day = r.day
	}
	return first.AddDate(0, 0, min(day, last.Day())-1), true, nil
}
