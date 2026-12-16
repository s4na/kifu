// Package directory combines read-only rosters and workspace-local preferences.
package directory

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/mail"
	"regexp"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"

	"go.yaml.in/yaml/v3"
)

type User struct {
	ID       string   `json:"id"`
	Nickname string   `json:"nickname"`
	Email    string   `json:"email"`
	Jobs     []string `json:"jobs,omitempty"`
	Access   string   `json:"access,omitempty"`
	Unlinked bool     `json:"unlinked,omitzero" yaml:"-"`
}

type Group struct {
	ID      string   `json:"id"`
	Name    string   `json:"name"`
	Members []string `json:"members"`
	Owner   string   `json:"owner,omitempty" yaml:"-"`
	Version int64    `json:"version,omitzero" yaml:"-"`
}

type Directory struct {
	Users  []User  `json:"users"`
	Teams  []Group `json:"teams"`
	Groups []Group `json:"groups"`
}

type Settings struct {
	Directory `yaml:",inline"`
	Files     []string          `yaml:"files"`
	Logins    map[string]string `yaml:"logins"`
}

var validID = regexp.MustCompile(`^[a-zA-Z0-9_.:-]{1,128}$`)

func externalID(id string) bool {
	return validID.MatchString(id) && id != "me" && !strings.HasPrefix(id, "local:") && !strings.HasPrefix(id, "token:") && !strings.HasPrefix(id, "temp:")
}

func validLabel(name string, limit int) bool {
	return strings.TrimSpace(name) != "" && utf8.RuneCountInString(name) <= limit && strings.IndexFunc(name, unicode.IsControl) < 0
}

// Load validates references after merging so a team can use members from several files.
func (cfg Settings) Load(files fs.FS) (Directory, error) {
	d := cfg.Directory
	for _, name := range cfg.Files {
		if !fs.ValidPath(name) || strings.Contains(name, "/") {
			return Directory{}, errors.New("directory.files にはファイル名だけを指定してください")
		}
		b, err := fs.ReadFile(files, name)
		if err != nil {
			return Directory{}, fmt.Errorf("名簿 %s を読み込めません: %w", name, err)
		}
		var src Directory
		dec := yaml.NewDecoder(bytes.NewReader(b))
		dec.KnownFields(true)
		if dec.Decode(&src) != nil || dec.Decode(new(Directory)) != io.EOF {
			return Directory{}, fmt.Errorf("名簿 %s の形式を確認してください", name)
		}
		d.Users = append(d.Users, src.Users...)
		d.Teams = append(d.Teams, src.Teams...)
		d.Groups = append(d.Groups, src.Groups...)
	}
	ids := map[string]bool{}
	for _, u := range d.Users {
		if !externalID(u.ID) || ids[u.ID] || !validLabel(u.Nickname, 256) {
			return Directory{}, errors.New("名簿のユーザーID、重複、ニックネームを確認してください")
		}
		if u.Access != "" && u.Access != "read" && u.Access != "write" {
			return Directory{}, errors.New("ユーザーの access には read または write を指定してください")
		}
		if u.Email != "" {
			a, err := mail.ParseAddress(u.Email)
			if err != nil || a.Address != u.Email {
				return Directory{}, errors.New("名簿のメールアドレスを確認してください")
			}
		}
		for _, job := range u.Jobs {
			if !validLabel(job, 256) {
				return Directory{}, errors.New("職種を確認してください")
			}
		}
		ids[u.ID] = true
	}
	groups := map[string]bool{}
	for _, list := range [][]Group{d.Teams, d.Groups} {
		for i, g := range list {
			if !externalID(g.ID) || groups[g.ID] || !validLabel(g.Name, 256) {
				return Directory{}, errors.New("チーム・グループのID、重複、名前を確認してください")
			}
			groups[g.ID] = true
			if err := checkMembers(g.Members, ids); err != nil {
				return Directory{}, err
			}
			if g.Members == nil {
				list[i].Members = []string{}
			}
		}
	}
	bound := map[string]bool{}
	for login, id := range cfg.Logins {
		// Stale mappings are deliberately kept inactive when the provider removes a user.
		if login == "" || !externalID(id) || bound[id] {
			return Directory{}, errors.New("directory.logins はログインIDと名簿IDを1対1で指定してください")
		}
		bound[id] = true
	}
	return d, nil
}

func checkMembers(members []string, users map[string]bool) error {
	seen := map[string]bool{}
	for _, id := range members {
		if !users[id] || seen[id] {
			return errors.New("メンバーには登録済みのユーザーIDを重複なく指定してください")
		}
		seen[id] = true
	}
	return nil
}

func (d Directory) Has(id string) bool {
	return slices.ContainsFunc(d.Users, func(u User) bool { return u.ID == id })
}

func (d Directory) CanReview(id string) bool {
	return slices.ContainsFunc(d.Users, func(u User) bool { return u.ID == id && !u.Unlinked && u.Access != "read" })
}

type Nickname struct {
	Nickname string `json:"nickname"`
}

type EditGroup struct {
	ID      string   `json:"id,omitempty"`
	Name    string   `json:"name,omitempty"`
	Members []string `json:"members,omitempty"`
	Version int64    `json:"version,omitzero"`
	Delete  bool     `json:"delete,omitzero"`
}

type Repository interface {
	LocalUsers() ([]User, error)
	Preferences() (map[string]string, []Group, error)
	SetNickname(string, string) error
	UpdateGroup(string, EditGroup) (Group, error)
}

type Service struct {
	Repo      Repository
	Actor     string
	Directory Directory
}

func (s Service) Rename(in Nickname) (Nickname, error) {
	in.Nickname = strings.TrimSpace(in.Nickname)
	if s.Actor == "" || (in.Nickname != "" && !validLabel(in.Nickname, 100)) {
		return Nickname{}, errors.New("ログインしてニックネームを100文字以内で入力してください")
	}
	return in, s.Repo.SetNickname(s.Actor, in.Nickname)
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
	return s.Repo.UpdateGroup(s.Actor, in)
}
