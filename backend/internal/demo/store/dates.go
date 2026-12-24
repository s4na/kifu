package store

import (
	"github.com/s4na/kifu/internal/item"
	"github.com/s4na/kifu/internal/persistence/sqlite"
	"go.yaml.in/yaml/v3"
	"time"
)

// RefreshDates loads the fixture only when the launcher's local day changes.
func RefreshDates(db sqlite.DB, now time.Time, data func(time.Time) []byte) error {
	tx, err := db.Begin()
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
	if err := yaml.Unmarshal(data(now), &seed); err != nil {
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
