package sprint

import "errors"

type SprintSettings struct {
	StartDay int `json:"start_day" jsonschema:"Sunday is 0 and Saturday is 6"`
	Weeks    int `json:"weeks" jsonschema:"1 or 2"`
}

type Repository interface {
	SprintSettings() (SprintSettings, error)
	SetSprintSettings(SprintSettings) error
}

type Service struct{ Repo Repository }

func (s Service) Load() (SprintSettings, error) { return s.Repo.SprintSettings() }
func (s Service) Save(v SprintSettings) (SprintSettings, error) {
	if v.StartDay < 0 || v.StartDay > 6 || (v.Weeks != 1 && v.Weeks != 2) {
		return SprintSettings{}, errors.New("開始曜日とスプリントの長さを確認してください")
	}
	return v, s.Repo.SetSprintSettings(v)
}
