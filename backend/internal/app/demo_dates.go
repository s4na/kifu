package app

import (
	"os"
	"regexp"
	"time"

	demostore "github.com/s4na/kifu/internal/demo/store"
)

// The demo container uses UTC. Use the launcher's local day for the seed
// without changing the clock used for ordinary application timestamps.
//
//declscope:shared // Demo setup and date refresh must agree on the reference date.
func demoNow() time.Time {
	now := time.Now()
	if zone, err := time.Parse("-0700", os.Getenv("KIFU_DEMO_OFFSET")); err == nil {
		return now.In(zone.Location())
	}
	return now
}

// Move the sample timeline. Keep the original time of day
// and the intervals between records, including across year boundaries.
//
//declscope:shared // Demo initialization and refresh share the fixture layout.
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

// RefreshDemoDates also handles snapshots saved before the demo tracked its
// local day. Never reset the workspace or touch items edited by the visitor.
func (s Services) RefreshDemoDates() error {
	if s.Config.Mode != "demo" {
		return nil
	}
	return s.refreshDemoDates(demoNow())
}

//declscope:shared // Demo startup refreshes dates in existing data.
func (s Services) refreshDemoDates(now time.Time) error {
	return demostore.RefreshDates(s.db, now, demoData)
}
