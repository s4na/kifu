package directory

import (
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"errors"
	"strings"

	"github.com/s4na/kifu/internal/persistence/sqlite"
)

type EditGroup struct {
	ID      string   `json:"id,omitempty"`
	Name    string   `json:"name,omitempty"`
	Members []string `json:"members,omitempty"`
	Version int64    `json:"version,omitzero"`
	Delete  bool     `json:"delete,omitzero"`
}

func (s Service) Save(in EditGroup) (Group, error) {
	if s.DB.Actor == "" {
		return Group{}, errors.New("グループの管理にはログインしてください")
	}
	if in.ID == "" && (in.Version != 0 || in.Delete) || in.ID != "" && in.Version < 1 {
		return Group{}, errors.New("グループを読み直してください")
	}
	if !in.Delete {
		in.Name = strings.TrimSpace(in.Name)
		if !validLabel(in.Name, 100) || len(in.Members) == 0 {
			return Group{}, errors.New("グループ名と1人以上のメンバーを指定してください")
		}
		ids := map[string]bool{}
		for _, u := range s.Directory.Users {
			ids[u.ID] = true
		}
		if err := checkMembers(in.Members, ids); err != nil {
			return Group{}, err
		}
	}
	return s.updateGroup(s.DB.Actor, in)
}

func (s Service) updateGroup(actor string, in EditGroup) (Group, error) {
	members, err := json.Marshal(in.Members)
	if err != nil {
		return Group{}, err
	}
	g := Group{ID: in.ID, Name: in.Name, Members: in.Members, Owner: actor, Version: in.Version + 1}
	var row *sql.Row
	switch {
	case in.Delete:
		g.Members = []string{}
		row = s.DB.QueryRow("DELETE FROM temporary_groups WHERE id=? AND owner=? AND version=? RETURNING id", in.ID, actor, in.Version)
	case in.ID == "":
		row = s.DB.QueryRow("INSERT INTO temporary_groups(id,owner,name,members) VALUES(?,?,?,?) RETURNING id", "temp:"+rand.Text(), actor, in.Name, string(members))
	default:
		row = s.DB.QueryRow("UPDATE temporary_groups SET name=?,members=?,version=version+1 WHERE id=? AND owner=? AND version=? RETURNING id", in.Name, string(members), in.ID, actor, in.Version)
	}
	err = row.Scan(&g.ID)
	if errors.Is(err, sql.ErrNoRows) {
		return Group{}, sqlite.ErrConflict
	}
	return g, err
}
