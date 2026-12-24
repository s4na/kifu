package store

import (
	"github.com/s4na/kifu/internal/activity"
	activitystore "github.com/s4na/kifu/internal/activity/store"
	"github.com/s4na/kifu/internal/persistence/sqlite"
	"github.com/s4na/kifu/internal/sprint"
)

func (s Repository) Load() (sprint.SprintSettings, error) {
	var v sprint.SprintSettings
	err := s.DB.QueryRow("SELECT start_day,weeks FROM sprint_settings WHERE id=1").Scan(&v.StartDay, &v.Weeks)
	return v, err
}

func (s Repository) Save(v sprint.SprintSettings) (sprint.SprintSettings, error) {
	return v, s.DB.Write(func(tx sqlite.Tx) error {
		result, err := tx.Exec("UPDATE sprint_settings SET start_day=?,weeks=? WHERE id=1 AND (start_day!=? OR weeks!=?)", v.StartDay, v.Weeks, v.StartDay, v.Weeks)
		if err != nil {
			return err
		}
		n, err := result.RowsAffected()
		if err != nil || n == 0 {
			return err
		}
		return activitystore.Record(tx, activity.Activity{Kind: "settings", Action: "sprint"})
	})
}
