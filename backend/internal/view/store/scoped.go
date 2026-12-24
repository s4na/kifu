package store

import (
	"encoding/json"
	"errors"
	"slices"

	"github.com/s4na/kifu/internal/view"
)

var errViewAccess = errors.New("このビューを利用できません")

func (s Repository) ListScopedViews(view.ScopedFilter) ([]view.ScopedView, error) {
	if s.DB.Actor == "" {
		return nil, errViewAccess
	}
	teams, err := json.Marshal(s.Teams)
	if err != nil {
		return nil, err
	}
	rows, err := s.DB.Query(`SELECT id,version,team_id,title,mode,query FROM scoped_views
 WHERE owner_id=? OR (team_id<>'' AND team_id IN (SELECT value FROM json_each(?))) ORDER BY id`, s.DB.Actor, string(teams))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	views := []view.ScopedView{}
	for rows.Next() {
		var v view.ScopedView
		if err := rows.Scan(&v.ID, &v.Version, &v.TeamID, &v.Title, &v.Mode, &v.Query); err != nil {
			return nil, err
		}
		v.Query = view.CleanQuery(v.Query)
		views = append(views, v)
	}
	return views, rows.Err()
}

// Match both scope columns on every mutation. A member of multiple teams cannot
// move a view between them, nor convert a private view into a team view.
//
//declscope:shared
func (s Repository) viewOwner(team string) (string, error) {
	if s.DB.Actor == "" {
		return "", errViewAccess
	}
	if team == "" {
		return s.DB.Actor, nil
	}
	if !slices.Contains(s.Teams, team) {
		return "", errViewAccess
	}
	return "", nil
}
