package view

import (
	"errors"
	"strings"
)

func (s ScopedService) SaveScopedView(v ScopedView) (ScopedView, error) {
	v.Title = strings.TrimSpace(v.Title)
	v.Query = CleanQuery(strings.TrimSpace(v.Query))
	if v.ID < 0 || v.Version < 0 || (v.ID == 0) != (v.Version == 0) || v.Title == "" || !ValidMode(v.Mode) {
		return ScopedView{}, errors.New("ビューのタイトル、表示モード、版番号を確認してください")
	}
	return s.store.SaveScopedView(v)
}
