package sqlite

import (
	"github.com/s4na/kifu/internal/domain/activity"
	"github.com/s4na/kifu/internal/domain/sprint"
)

func (s DB) SprintSettings() (sprint.SprintSettings, error) {
	var v sprint.SprintSettings
	err := s.db.QueryRow("SELECT start_day,weeks FROM sprint_settings WHERE id=1").Scan(&v.StartDay, &v.Weeks)
	return v, err
}
func (s DB) SetSprintSettings(v sprint.SprintSettings) error {
	return s.write(func(tx writer) error {
		result, err := tx.Exec("UPDATE sprint_settings SET start_day=?,weeks=? WHERE id=1 AND (start_day!=? OR weeks!=?)", v.StartDay, v.Weeks, v.StartDay, v.Weeks)
		if err != nil {
			return err
		}
		n, err := result.RowsAffected()
		if err != nil || n == 0 {
			return err
		}
		return tx.record(activity.Activity{Kind: "settings", Action: "sprint"})
	})
}
