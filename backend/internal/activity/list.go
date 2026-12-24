package activity

import "errors"

func (s Service) List(f ActivityFilter) (ActivityList, error) {
	if f.Before < 0 || f.ItemID < 0 || (f.Source != "" && f.Source != "web" && f.Source != "cli" && f.Source != "mcp") {
		return ActivityList{}, errors.New("操作元または履歴の ID を確認してください")
	}
	return s.store.List(f)
}
