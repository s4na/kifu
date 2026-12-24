package store

import (
	"encoding/json"

	"github.com/s4na/kifu/internal/view"
)

func (s Repository) ListScopedViews(view.ScopedFilter) ([]view.ScopedView, error) {
	if s.DB.Actor == "" {
		return nil, view.ErrViewAccess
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
