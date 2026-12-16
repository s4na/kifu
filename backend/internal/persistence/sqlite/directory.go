package sqlite

import (
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"errors"
	"slices"

	"github.com/s4na/kifu/internal/domain/directory"
	"github.com/s4na/kifu/internal/domain/item"
)

func (s DB) WithDirectory(actor string, d directory.Directory) DB {
	s.actor, s.directory = actor, d
	s.teams = nil
	s.members = map[string][]string{}
	for _, team := range d.Teams {
		if actor != "" && slices.Contains(team.Members, actor) {
			s.teams = append(s.teams, team.ID)
		}
		s.members[team.ID] = team.Members
	}
	for _, group := range d.Groups {
		s.members[group.ID] = group.Members
	}
	return s
}

func (s DB) LocalUsers() ([]directory.User, error) {
	rows, err := s.db.Query("SELECT id,handle FROM users ORDER BY handle")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var users []directory.User
	for rows.Next() {
		var u directory.User
		if err := rows.Scan(&u.ID, &u.Nickname); err != nil {
			return nil, err
		}
		u.ID = "local:" + u.ID
		users = append(users, u)
	}
	return users, rows.Err()
}

func (s DB) Preferences() (map[string]string, []directory.Group, error) {
	rows, err := s.db.Query("SELECT user_id,nickname FROM nicknames")
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()
	names := map[string]string{}
	for rows.Next() {
		var id, name string
		if err := rows.Scan(&id, &name); err != nil {
			return nil, nil, err
		}
		names[id] = name
	}
	if err := rows.Err(); err != nil {
		return nil, nil, err
	}
	groups, err := s.db.Query("SELECT id,owner,name,members,version FROM temporary_groups ORDER BY name,id")
	if err != nil {
		return nil, nil, err
	}
	defer groups.Close()
	var result []directory.Group
	for groups.Next() {
		var g directory.Group
		var data string
		if err := groups.Scan(&g.ID, &g.Owner, &g.Name, &data, &g.Version); err != nil {
			return nil, nil, err
		}
		if err := json.Unmarshal([]byte(data), &g.Members); err != nil {
			return nil, nil, err
		}
		result = append(result, g)
	}
	return names, result, groups.Err()
}

func (s DB) SetNickname(actor, name string) error {
	if name == "" {
		_, err := s.db.Exec("DELETE FROM nicknames WHERE user_id=?", actor)
		return err
	}
	_, err := s.db.Exec("INSERT INTO nicknames(user_id,nickname) VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET nickname=excluded.nickname", actor, name)
	return err
}

func (s DB) UpdateGroup(actor string, in directory.EditGroup) (directory.Group, error) {
	members, err := json.Marshal(in.Members)
	if err != nil {
		return directory.Group{}, err
	}
	g := directory.Group{ID: in.ID, Name: in.Name, Members: in.Members, Owner: actor, Version: in.Version + 1}
	var row *sql.Row
	switch {
	case in.Delete:
		g.Members = []string{}
		row = s.db.QueryRow("DELETE FROM temporary_groups WHERE id=? AND owner=? AND version=? RETURNING id", in.ID, actor, in.Version)
	case in.ID == "":
		row = s.db.QueryRow("INSERT INTO temporary_groups(id,owner,name,members) VALUES(?,?,?,?) RETURNING id", "temp:"+rand.Text(), actor, in.Name, string(members))
	default:
		row = s.db.QueryRow("UPDATE temporary_groups SET name=?,members=?,version=version+1 WHERE id=? AND owner=? AND version=? RETURNING id", in.Name, string(members), in.ID, actor, in.Version)
	}
	err = row.Scan(&g.ID)
	if errors.Is(err, sql.ErrNoRows) {
		return directory.Group{}, item.ErrConflict
	}
	return g, err
}
