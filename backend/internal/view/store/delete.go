package store

import (
	"github.com/s4na/kifu/internal/persistence/sqlite"
	"github.com/s4na/kifu/internal/view"
)

func (s Repository) Remove(v view.ScopedVersion) error {
	owner, err := view.Owner(s.DB.Actor, s.Teams, v.TeamID)
	if err != nil {
		return err
	}
	result, err := s.DB.Exec("DELETE FROM scoped_views WHERE id=? AND version=? AND owner_id=? AND team_id=?", v.ID, v.Version, owner, v.TeamID)
	if err != nil {
		return err
	}
	if n, err := result.RowsAffected(); err != nil {
		return err
	} else if n == 0 {
		return sqlite.ErrConflict
	}
	return nil
}
