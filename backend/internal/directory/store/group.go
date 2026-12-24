package store

import (
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"errors"

	"github.com/s4na/kifu/internal/directory"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

func (s Repository) UpdateGroup(actor string, in directory.EditGroup) (directory.Group, error) {
	members, err := json.Marshal(in.Members)
	if err != nil {
		return directory.Group{}, err
	}
	g := directory.Group{ID: in.ID, Name: in.Name, Members: in.Members, Owner: actor, Version: in.Version + 1}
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
		return directory.Group{}, sqlite.ErrConflict
	}
	return g, err
}
