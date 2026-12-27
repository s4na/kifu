package directory

import (
	"reflect"
	"strings"
	"testing"
	"testing/fstest"
)

func TestLoadMultipleRosters(t *testing.T) {
	files := fstest.MapFS{
		"google.json":  {Data: []byte(`{"users":[{"id":"google:1","nickname":"XXX XX","email":"blue@example.org","jobs":["営業","企画"]}],"teams":[{"id":"sales","name":"営業","members":["google:1"]}],"groups":[]}`)},
		"project.yaml": {Data: []byte("groups:\n  - {id: project, name: 制作, members: [staff, 'google:1']}\n")},
	}
	cfg := Settings{Directory: Directory{Users: []User{{ID: "staff", Nickname: "XXX XX"}}}, Files: []string{"project.yaml", "google.json"}}
	d, err := cfg.Load(files)
	if err != nil || len(d.Users) != 2 || !reflect.DeepEqual(d.Users[1].Jobs, []string{"営業", "企画"}) || len(d.Groups[0].Members) != 2 || d.Teams[0].Members[0] != "google:1" {
		t.Fatal(d, err)
	}
	for _, f := range [][]string{{"google.json", "google.json"}, {"project.yaml"}, {"../google.json"}, {"missing.json"}} {
		cfg.Files = f
		if _, err := cfg.Load(files); err == nil {
			t.Fatal("invalid roster accepted", f)
		}
	}
}
func TestRejectAmbiguousIdentities(t *testing.T) {
	for _, cfg := range []Settings{
		{Logins: map[string]string{"one": "id", "two": "id"}},
		{Directory: Directory{Users: []User{{ID: "local:x", Nickname: "XXX XX"}}}},
		{Directory: Directory{Users: []User{{ID: "me", Nickname: "XXX XX"}}}},
		{Directory: Directory{Teams: []Group{{ID: "both", Name: "チーム"}}, Groups: []Group{{ID: "both", Name: "グループ"}}}},
		{Directory: Directory{Users: []User{{ID: "one", Nickname: "XXX XX"}}, Teams: []Group{{ID: "team", Name: "制作", Members: []string{"one", "one"}}}}},
	} {
		if _, err := cfg.Load(nil); err == nil {
			t.Fatal("invalid identity accepted", cfg)
		}
	}
}

func TestImportedNameLength(t *testing.T) {
	cfg := Settings{Directory: Directory{Users: []User{{ID: "google:1", Nickname: strings.Repeat("Ｘ", 256)}}}}
	if _, err := cfg.Load(nil); err != nil {
		t.Fatal(err)
	}
	cfg.Users[0].Nickname += "Ｘ"
	if _, err := cfg.Load(nil); err == nil {
		t.Fatal("oversized name accepted")
	}
}
