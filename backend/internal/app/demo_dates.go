package app

import (
	"os"
	"regexp"
	"time"
)

// The demo container uses UTC. Use the launcher's local day for the seed
// without changing the clock used for ordinary application timestamps.
func demoNow() time.Time {
	now := time.Now()
	if zone, err := time.Parse("-0700", os.Getenv("KIFU_DEMO_OFFSET")); err == nil {
		return now.In(zone.Location())
	}
	return now
}

// Move the sample timeline only when seeding. Keep the original time of day
// and the intervals between records, including across year boundaries.
func demoData(now time.Time) []byte {
	const format = time.DateOnly
	anchor, _ := time.Parse(format, "2026-12-17")
	today, _ := time.Parse(format, now.Format(format))
	dates := regexp.MustCompile(`(?m)^(?:created_at|    (?:planned_start|planned_end|due|resume_date|release_date|completed_at|archived)): "?[0-9]{4}-[0-9]{2}-[0-9]{2}`)
	return dates.ReplaceAllFunc(demoYAML, func(line []byte) []byte {
		index := len(line) - len(format)
		date, err := time.Parse(format, string(line[index:]))
		if err != nil {
			return line
		}
		return []byte(string(line[:index]) + today.Add(date.Sub(anchor)).Format(format))
	})
}
