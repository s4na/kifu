package store

import (
	"database/sql"
	"errors"

	"github.com/s4na/kifu/internal/persistence/sqlite"
	"github.com/s4na/kifu/internal/view"
)

func (s Repository) SaveScopedView(v view.ScopedView) (view.ScopedView, error) {
	owner, err := view.Owner(s.DB.Actor, s.Teams, v.TeamID)
	if err != nil {
		return view.ScopedView{}, err
	}
	if v.ID == 0 {
		err = s.DB.QueryRow(`INSERT INTO scoped_views(owner_id,team_id,title,mode,query) VALUES(?,?,?,?,?) RETURNING id,version`,
			owner, v.TeamID, v.Title, v.Mode, v.Query).Scan(&v.ID, &v.Version)
	} else {
		err = s.DB.QueryRow(`UPDATE scoped_views SET title=?,mode=?,query=?,version=version+1
 WHERE id=? AND version=? AND owner_id=? AND team_id=? RETURNING version`,
			v.Title, v.Mode, v.Query, v.ID, v.Version, owner, v.TeamID).Scan(&v.Version)
		if errors.Is(err, sql.ErrNoRows) {
			return view.ScopedView{}, sqlite.ErrConflict
		}
	}
	return v, err
}
