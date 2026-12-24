package view

import (
	"errors"
	"slices"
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

var ErrViewAccess = errors.New("このビューを利用できません")

// Match both scope columns on every mutation. A member of multiple teams cannot
// move a view between them, nor convert a private view into a team view.
func Owner(actor string, teams []string, team string) (string, error) {
	if actor == "" {
		return "", ErrViewAccess
	}
	if team == "" {
		return actor, nil
	}
	if !slices.Contains(teams, team) {
		return "", ErrViewAccess
	}
	return "", nil
}
