package directory

import (
	"errors"
	"strings"
)

type EditGroup struct {
	ID      string   `json:"id,omitempty"`
	Name    string   `json:"name,omitempty"`
	Members []string `json:"members,omitempty"`
	Version int64    `json:"version,omitzero"`
	Delete  bool     `json:"delete,omitzero"`
}

func (s Service) Save(in EditGroup) (Group, error) {
	if s.Actor == "" {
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
	return s.store.UpdateGroup(s.Actor, in)
}
