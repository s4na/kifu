package view

import (
	"database/sql"
	"errors"
	"strings"

	"github.com/s4na/kifu/internal/persistence/sqlite"
)

func (s ScopedService) SaveScopedView(v ScopedView) (ScopedView, error) {
	v.Title = strings.TrimSpace(v.Title)
	v.Query = CleanQuery(strings.TrimSpace(v.Query))
	if v.ID < 0 || v.Version < 0 || (v.ID == 0) != (v.Version == 0) || v.Title == "" || !ValidMode(v.Mode) {
		return ScopedView{}, errors.New("ビューのタイトル、表示モード、版番号を確認してください")
	}
	owner, err := s.viewOwner(v.TeamID)
	if err != nil {
		return ScopedView{}, err
	}
	if v.ID == 0 {
		err = s.DB.QueryRow(`INSERT INTO scoped_views(owner_id,team_id,title,mode,query) VALUES(?,?,?,?,?) RETURNING id,version`,
			owner, v.TeamID, v.Title, v.Mode, v.Query).Scan(&v.ID, &v.Version)
	} else {
		err = s.DB.QueryRow(`UPDATE scoped_views SET title=?,mode=?,query=?,version=version+1
 WHERE id=? AND version=? AND owner_id=? AND team_id=? RETURNING version`,
			v.Title, v.Mode, v.Query, v.ID, v.Version, owner, v.TeamID).Scan(&v.Version)
		if errors.Is(err, sql.ErrNoRows) {
			return ScopedView{}, sqlite.ErrConflict
		}
	}
	return v, err
}
