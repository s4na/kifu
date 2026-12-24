package recurrence

import (
	"errors"
	"strconv"
	"strings"
	"time"
)

type Rule struct {
	Unit       string
	Interval   int
	Days       string
	Month, Day int
	Business   int
	Ordinal    int
	Weekday    time.Weekday
	Adjust     string
	CalendarID int64
	Until      string
}

//declscope:shared
var errRule = errors.New("繰り返しの間隔、日付、休日の扱いを確認してください")

// Keep the original four unqualified strings valid for saved issues and CLI clients.
func ParseRule(raw string) (Rule, error) {
	unit, rest, more := strings.Cut(raw, ";")
	r := Rule{Unit: unit, Interval: 1}
	switch unit {
	case "daily", "business", "weekly", "monthly", "yearly", "weekdays":
	default:
		return r, errRule
	}
	if len(raw) > 256 {
		return r, errRule
	}
	seen := map[string]bool{}
	monthly := unit == "monthly"
	selectors := 0
	for more {
		var part string
		part, rest, more = strings.Cut(rest, ";")
		key, v, ok := strings.Cut(part, "=")
		if !ok || v == "" || seen[key] {
			return r, errRule
		}
		seen[key] = true
		val, err := strconv.Atoi(v)
		number := err == nil && strconv.Itoa(val) == v
		switch key {
		case "interval":
			if !number || val < 1 || val > 365 || unit == "weekdays" {
				return r, errRule
			}
			r.Interval = val
		case "days":
			if unit != "weekly" || !validWeekdays(v) {
				return r, errRule
			}
			r.Days = v
		case "month":
			if unit != "yearly" || !number || val < 1 || val > 12 {
				return r, errRule
			}
			r.Month = val
		case "day":
			if (!monthly && unit != "yearly") || !number || val < 1 || val > 31 {
				return r, errRule
			}
			r.Day = val
			selectors++
		case "last":
			if !monthly || v != "1" {
				return r, errRule
			}
			r.Day = 31 // Clamp to the last day even when the first deadline was earlier.
			selectors++
		case "business":
			if !monthly || !number || val == 0 || val < -31 || val > 31 {
				return r, errRule
			}
			r.Business = val
			selectors++
		case "nth":
			rank, weekday, ok := strings.Cut(v, ":")
			if !monthly || !ok || len(rank) != 1 || !strings.Contains("12345L", rank) || len(weekday) != 1 || !validWeekdays(weekday) {
				return r, errRule
			}
			r.Ordinal = int(rank[0] - '0')
			if rank == "L" {
				r.Ordinal = -1
			}
			r.Weekday = time.Weekday(weekday[0] - '0')
			selectors++
		case "adjust":
			if v != "previous" && v != "next" && v != "skip" {
				return r, errRule
			}
			r.Adjust = v
		case "calendar":
			if !number || val < 1 {
				return r, errRule
			}
			r.CalendarID = int64(val)
		case "until":
			if _, err := time.Parse(time.DateOnly, v); err != nil {
				return r, errRule
			}
			r.Until = v
		default:
			return r, errRule
		}
	}
	if selectors > 1 || (unit == "yearly" && ((r.Month == 0) != (r.Day == 0) || r.Day > time.Date(2000, time.Month(r.Month)+1, 0, 0, 0, 0, 0, time.UTC).Day())) {
		return r, errRule
	}
	business := unit == "business" || r.Business != 0
	if (business && r.Adjust != "") || (!business && r.Adjust == "" && r.CalendarID != 0) {
		return r, errRule
	}
	return r, nil
}
