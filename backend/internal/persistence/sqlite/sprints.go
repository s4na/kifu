package sqlite

import "github.com/s4na/kifu/internal/domain/sprint"

func (s DB) SprintSettings() (sprint.SprintSettings, error) {
	var v sprint.SprintSettings
	err := s.db.QueryRow("SELECT start_day,weeks FROM sprint_settings WHERE id=1").Scan(&v.StartDay, &v.Weeks)
	return v, err
}
func (s DB) SetSprintSettings(v sprint.SprintSettings) error {
	_, err := s.db.Exec("UPDATE sprint_settings SET start_day=?,weeks=? WHERE id=1", v.StartDay, v.Weeks)
	return err
}
