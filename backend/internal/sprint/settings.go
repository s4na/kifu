package sprint

import "errors"

type SprintSettings struct {
	StartDay int `json:"start_day" jsonschema:"Sunday is 0 and Saturday is 6"`
	Weeks    int `json:"weeks" jsonschema:"1 or 2"`
}

func (s Service) Save(v SprintSettings) (SprintSettings, error) {
	if v.StartDay < 0 || v.StartDay > 6 || (v.Weeks != 1 && v.Weeks != 2) {
		return SprintSettings{}, errors.New("開始曜日とスプリントの長さを確認してください")
	}
	return s.store.Save(v)
}
