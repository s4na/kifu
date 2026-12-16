package view

import (
	"errors"

	"github.com/s4na/kifu/internal/persistence/sqlite"
)

func (s ScopedService) DeleteScopedView(v ScopedVersion) (ScopedVersion, error) {
	if v.ID <= 0 || v.Version <= 0 {
		return ScopedVersion{}, errors.New("ビューの ID と版番号を確認してください")
	}
	return v, s.remove(v)
}

func (s ScopedService) remove(v ScopedVersion) error {
	owner, err := s.viewOwner(v.TeamID)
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
