package directory

import (
	"encoding/json"

	"github.com/s4na/kifu/internal/persistence/sqlite"
)

type Service struct {
	DB        sqlite.DB
	Directory Directory
}

func (s Service) LocalUsers() ([]User, error) {
	rows, err := s.DB.Query("SELECT id,handle FROM users ORDER BY handle")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var users []User
	for rows.Next() {
		var u User
		if err := rows.Scan(&u.ID, &u.Nickname); err != nil {
			return nil, err
		}
		u.ID = "local:" + u.ID
		users = append(users, u)
	}
	return users, rows.Err()
}

func (s Service) Preferences() (map[string]string, []Group, error) {
	rows, err := s.DB.Query("SELECT user_id,nickname FROM nicknames")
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
	groups, err := s.DB.Query("SELECT id,owner,name,members,version FROM temporary_groups ORDER BY name,id")
	if err != nil {
		return nil, nil, err
	}
	defer groups.Close()
	var result []Group
	for groups.Next() {
		var g Group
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
