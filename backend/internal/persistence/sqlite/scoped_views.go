package sqlite

import (
	"database/sql"
	"encoding/json"
	"errors"
	"slices"

	"github.com/s4na/kifu/internal/domain/item"
	"github.com/s4na/kifu/internal/domain/view"
)

var errViewAccess = errors.New("このビューを利用できません")

func (s DB) ScopedViews() ([]view.ScopedView, error) {
	if s.actor == "" {
		return nil, errViewAccess
	}
	teams, err := json.Marshal(s.teams)
	if err != nil {
		return nil, err
	}
	rows, err := s.db.Query(`SELECT id,version,team_id,title,mode,query FROM scoped_views
 WHERE owner_id=? OR (team_id<>'' AND team_id IN (SELECT value FROM json_each(?))) ORDER BY id`, s.actor, string(teams))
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
		views = append(views, v)
	}
	return views, rows.Err()
}

// Match both scope columns on every mutation. A member of multiple teams cannot
// move a view between them, nor convert a private view into a team view.
func (s DB) viewOwner(team string) (string, error) {
	if s.actor == "" {
		return "", errViewAccess
	}
	if team == "" {
		return s.actor, nil
	}
	if !slices.Contains(s.teams, team) {
		return "", errViewAccess
	}
	return "", nil
}

func (s DB) SaveScopedView(v view.ScopedView) (view.ScopedView, error) {
	owner, err := s.viewOwner(v.TeamID)
	if err != nil {
		return view.ScopedView{}, err
	}
	if v.ID == 0 {
		err = s.db.QueryRow(`INSERT INTO scoped_views(owner_id,team_id,title,mode,query) VALUES(?,?,?,?,?) RETURNING id,version`,
			owner, v.TeamID, v.Title, v.Mode, v.Query).Scan(&v.ID, &v.Version)
	} else {
		err = s.db.QueryRow(`UPDATE scoped_views SET title=?,mode=?,query=?,version=version+1
 WHERE id=? AND version=? AND owner_id=? AND team_id=? RETURNING version`,
			v.Title, v.Mode, v.Query, v.ID, v.Version, owner, v.TeamID).Scan(&v.Version)
		if errors.Is(err, sql.ErrNoRows) {
			return view.ScopedView{}, item.ErrConflict
		}
	}
	return v, err
}

func (s DB) DeleteScopedView(v view.ScopedVersion) error {
	owner, err := s.viewOwner(v.TeamID)
	if err != nil {
		return err
	}
	result, err := s.db.Exec("DELETE FROM scoped_views WHERE id=? AND version=? AND owner_id=? AND team_id=?", v.ID, v.Version, owner, v.TeamID)
	if err != nil {
		return err
	}
	if n, err := result.RowsAffected(); err != nil {
		return err
	} else if n == 0 {
		return item.ErrConflict
	}
	return nil
}
