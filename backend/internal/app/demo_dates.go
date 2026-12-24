package app

import (
	"os"
	"regexp"
	"time"

	"github.com/s4na/kifu/internal/item"
	"go.yaml.in/yaml/v3"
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
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec("CREATE TABLE IF NOT EXISTS demo_day (id INTEGER PRIMARY KEY, day TEXT NOT NULL)"); err != nil {
		return err
	}
	today := now.Format(time.DateOnly)
	var current bool
	if err := tx.QueryRow("SELECT EXISTS(SELECT 1 FROM demo_day WHERE id=1 AND day=?)", today).Scan(&current); err != nil || current {
		return err
	}
	var seed struct {
		Items []item.Item `yaml:"items"`
	}
	if err := yaml.Unmarshal(demoData(now), &seed); err != nil {
		return err
	}
	for _, i := range seed.Items {
		// Archive and restore do not bump version. The seed itself can have
		// an archive event, but only visitors create or restore items.
		// Check the archive state too, to protect newly archived samples.
		if _, err := tx.Exec(`UPDATE items SET planned_start=?,planned_end=?,due=?,resume_date=?,release_date=?,
 completed_at=nullif(?,''),archived_at=nullif(?,'')
 WHERE id=? AND version=1 AND kind=? AND title=?
 AND (archived_at IS NOT NULL)=?
 AND NOT EXISTS (SELECT 1 FROM activity WHERE item_id=items.id AND action IN ('create','restore'))`,
			i.PlannedStart, i.PlannedEnd, i.Due, i.ResumeDate, i.ReleaseDate, i.CompletedAt, i.Archived,
			i.ID, i.Kind, i.Title, i.Archived != ""); err != nil {
			return err
		}
	}
	if _, err := tx.Exec("INSERT OR REPLACE INTO demo_day(id, day) VALUES(1, ?)", today); err != nil {
		return err
	}
	return tx.Commit()
}
