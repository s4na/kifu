package view

import (
	"errors"
	"strings"
)

// Scoped views store filters separately from shared items. A missing TeamID means
// the current user's private view. Neither owner nor membership comes from JSON.
type ScopedView struct {
	ID      int64  `json:"id"`
	Version int64  `json:"version"`
	TeamID  string `json:"team_id,omitempty"`
	Title   string `json:"title"`
	Mode    string `json:"mode"`
	Query   string `json:"query"`
}

type ScopedFilter struct{}

type ScopedVersion struct {
	ID      int64  `json:"id"`
	Version int64  `json:"version"`
	TeamID  string `json:"team_id,omitempty"`
}

type ScopedRepository interface {
	ScopedViews() ([]ScopedView, error)
	SaveScopedView(ScopedView) (ScopedView, error)
	DeleteScopedView(ScopedVersion) error
}

type ScopedService struct{ Repo ScopedRepository }

func (s ScopedService) ListScopedViews(ScopedFilter) ([]ScopedView, error) {
	return s.Repo.ScopedViews()
}

func (s ScopedService) SaveScopedView(v ScopedView) (ScopedView, error) {
	v.Title = strings.TrimSpace(v.Title)
	v.Query = strings.TrimSpace(v.Query)
	if v.ID < 0 || v.Version < 0 || (v.ID == 0) != (v.Version == 0) || v.Title == "" || !ValidMode(v.Mode) {
		return ScopedView{}, errors.New("ビューのタイトル、表示モード、版番号を確認してください")
	}
	return s.Repo.SaveScopedView(v)
}

func (s ScopedService) DeleteScopedView(v ScopedVersion) (ScopedVersion, error) {
	if v.ID <= 0 || v.Version <= 0 {
		return ScopedVersion{}, errors.New("ビューの ID と版番号を確認してください")
	}
	return v, s.Repo.DeleteScopedView(v)
}
