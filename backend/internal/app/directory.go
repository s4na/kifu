package app

import (
	"errors"
	"maps"
	"os"
	"slices"

	"github.com/s4na/kifu/internal/account"
	"github.com/s4na/kifu/internal/directory"
)

// Imported identities are bound only by an explicit administrator mapping.
// A user missing from a refreshed roster cannot inherit another member's access.
func (s Services) MemberID(user account.User) (string, bool) {
	if s.logins != nil {
		id := s.logins[user.Handle]
		return id, id != "" && s.roster.Has(id)
	}
	if s.Auth.Password {
		return "local:" + user.ID, true
	}
	return user.ID, true
}

func (s Services) ReadOnly(id string) bool {
	return slices.ContainsFunc(s.roster.Users, func(u directory.User) bool {
		return u.ID == id && u.Access == "read"
	})
}

//declscope:shared // Service initialization delegates directory configuration.
func (s *Services) configureDirectory(cfg directory.Settings) error {
	root, err := cfg.Load(os.DirFS("/directory"))
	if err != nil {
		return err
	}
	s.logins = cfg.Logins
	if !s.Auth.Password && !s.Collaboration.Enabled && slices.ContainsFunc(root.Users, func(u directory.User) bool { return u.Access != "" }) {
		return errors.New("ユーザーごとに権限を設定するにはログインを有効にしてください")
	}
	if s.Auth.Password || s.Collaboration.Enabled {
		if cfg.Logins == nil && (len(root.Users) > 0 || len(cfg.Files) > 0) {
			return errors.New("ログインIDと名簿のユーザーIDの対応を directory.logins に指定してください")
		}
		if cfg.Logins == nil && !s.Auth.Password {
			for _, handle := range slices.Sorted(maps.Keys(s.Collaboration.Members)) {
				root.Users = append(root.Users, directory.User{ID: "token:" + handle, Nickname: handle})
			}
		}
	}
	linked := map[string]bool{}
	for _, id := range cfg.Logins {
		linked[id] = true
	}
	for i, u := range root.Users {
		root.Users[i].Unlinked = (!s.Auth.Password && !s.Collaboration.Enabled) || (cfg.Logins != nil && !linked[u.ID])
	}
	s.legacyUsers = s.Config.Users
	s.roster = root
	updated, err := s.ForMember("")
	if err != nil {
		return err
	}
	*s = updated
	return nil
}

// ForMember returns a request-local copy. Stored user IDs never come from JSON.
func (s Services) ForMember(id string) (Services, error) {
	d := s.roster
	if s.Auth.Password && s.logins == nil {
		// Accounts can be added by the CLI while the server is running.
		users, err := s.People.LocalUsers()
		if err != nil {
			return Services{}, err
		}
		d.Users = users
	} else {
		d.Users = slices.Clone(d.Users)
	}
	if id != "" && !d.Has(id) {
		return Services{}, errors.New("未登録のユーザーです")
	}
	if len(d.Users) == 0 {
		return s, nil
	}
	names, groups, err := s.People.Preferences()
	if err != nil {
		return Services{}, err
	}
	active := make(map[string]bool, len(d.Users))
	s.Config.Users = slices.Clone(s.legacyUsers)
	for i, u := range d.Users {
		s.Config.Users = append(s.Config.Users, u.ID)
		active[u.ID] = true
		if name := names[u.ID]; name != "" {
			d.Users[i].Nickname = name
		}
	}
	for _, name := range s.legacyUsers {
		if active[name] {
			return Services{}, errors.New("users の名前と名簿のIDが重複しています")
		}
	}
	for i, g := range groups {
		groups[i].Members = slices.DeleteFunc(g.Members, func(id string) bool { return !active[id] })
	}
	d.Groups = append(slices.Clip(d.Groups), groups...)
	if d.Groups == nil {
		d.Groups = []directory.Group{}
	}
	if d.Teams == nil {
		d.Teams = []directory.Group{}
	}
	s.Config.Directory = &d
	s.Config.Me = id
	s.Config.ReadOnly = s.ReadOnly(id)
	s.Config.Collaboration = s.Collaboration.Enabled && !s.Config.ReadOnly
	s.bind(id, d)
	return s, nil
}
