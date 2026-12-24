//declscope:namespace recurrence

package recurrence

import (
	"errors"
	"strconv"
	"strings"
	"time"
)

type Rule struct {
	unit       string
	interval   int
	days       string
	month, day int
	business   int
	ordinal    int
	weekday    time.Weekday
	Adjust     string
	CalendarID int64
	Until      string
}

var errRule = errors.New("繰り返しの間隔、日付、休日の扱いを確認してください")

// Keep the original four unqualified strings valid for saved issues and CLI clients.
func ParseRule(raw string) (Rule, error) {
	unit, rest, more := strings.Cut(raw, ";")
	r := Rule{unit: unit, interval: 1}
	switch unit {
	case "daily", "business", "weekly", "monthly", "yearly", "weekdays":
	default:
		return r, errRule
	}
	if len(raw) > 256 {
		return r, errRule
	}
	seen := map[string]bool{}
	selectors := 0
	for more {
		var part string
		part, rest, more = strings.Cut(rest, ";")
		key, v, ok := strings.Cut(part, "=")
		if !ok || v == "" || seen[key] {
			return r, errRule
		}
		seen[key] = true
		switch key {
		case "day", "last", "business", "nth":
			selectors++
			if !r.setDay(key, v) {
				return r, errRule
			}
		default:
			if !r.setOption(key, v) {
				return r, errRule
			}
		}
	}
	if selectors > 1 || (unit == "yearly" && ((r.month == 0) != (r.day == 0) || r.day > time.Date(2000, time.Month(r.month)+1, 0, 0, 0, 0, 0, time.UTC).Day())) {
		return r, errRule
	}
	business := unit == "business" || r.business != 0
	if (business && r.Adjust != "") || (!business && r.Adjust == "" && r.CalendarID != 0) {
		return r, errRule
	}
	return r, nil
}

func (r *Rule) setOption(key, v string) bool {
	unit := r.unit
	val, err := strconv.Atoi(v)
	number := err == nil && strconv.Itoa(val) == v
	switch key {
	case "interval":
		if !number || val < 1 || val > 365 || unit == "weekdays" {
			return false
		}
		r.interval = val
	case "days":
		if unit != "weekly" || !validWeekdays(v) {
			return false
		}
		r.days = v
	case "month":
		if unit != "yearly" || !number || val < 1 || val > 12 {
			return false
		}
		r.month = val
	case "adjust":
		if v != "previous" && v != "next" && v != "skip" {
			return false
		}
		r.Adjust = v
	case "calendar":
		if !number || val < 1 {
			return false
		}
		r.CalendarID = int64(val)
	case "until":
		if _, err := time.Parse(time.DateOnly, v); err != nil {
			return false
		}
		r.Until = v
	default:
		return false
	}
	return true
}

func (r *Rule) setDay(key, v string) bool {
	monthly := r.unit == "monthly"
	val, err := strconv.Atoi(v)
	number := err == nil && strconv.Itoa(val) == v
	switch key {
	case "day":
		if (!monthly && r.unit != "yearly") || !number || val < 1 || val > 31 {
			return false
		}
		r.day = val
	case "last":
		if !monthly || v != "1" {
			return false
		}
		r.day = 31 // Clamp to the last day even when the first deadline was earlier.
	case "business":
		if !monthly || !number || val == 0 || val < -31 || val > 31 {
			return false
		}
		r.business = val
	case "nth":
		rank, weekday, ok := strings.Cut(v, ":")
		if !monthly || !ok || len(rank) != 1 || !strings.Contains("12345L", rank) || len(weekday) != 1 || !validWeekdays(weekday) {
			return false
		}
		r.ordinal = int(rank[0] - '0')
		if rank == "L" {
			r.ordinal = -1
		}
		r.weekday = time.Weekday(weekday[0] - '0')
	default:
		return false
	}
	return true
}
