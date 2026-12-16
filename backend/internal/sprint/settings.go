package sprint

import (
	"errors"

	"github.com/s4na/kifu/internal/activity"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

type SprintSettings struct {
	StartDay int `json:"start_day" jsonschema:"Sunday is 0 and Saturday is 6"`
	Weeks    int `json:"weeks" jsonschema:"1 or 2"`
}

type Service struct{ DB sqlite.DB }

func (s Service) Load() (SprintSettings, error) {
	var v SprintSettings
	err := s.DB.QueryRow("SELECT start_day,weeks FROM sprint_settings WHERE id=1").Scan(&v.StartDay, &v.Weeks)
	return v, err
}

func (s Service) Save(v SprintSettings) (SprintSettings, error) {
	if v.StartDay < 0 || v.StartDay > 6 || (v.Weeks != 1 && v.Weeks != 2) {
		return SprintSettings{}, errors.New("開始曜日とスプリントの長さを確認してください")
	}
	return v, s.DB.Write(func(tx sqlite.Tx) error {
		result, err := tx.Exec("UPDATE sprint_settings SET start_day=?,weeks=? WHERE id=1 AND (start_day!=? OR weeks!=?)", v.StartDay, v.Weeks, v.StartDay, v.Weeks)
		if err != nil {
			return err
		}
		n, err := result.RowsAffected()
		if err != nil || n == 0 {
			return err
		}
		return activity.Record(tx, activity.Activity{Kind: "settings", Action: "sprint"})
	})
}
