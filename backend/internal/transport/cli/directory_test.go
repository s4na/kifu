package cli

import (
	"encoding/json"
	"errors"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/s4na/kifu/internal/directory"
)

func TestDirectoryCommands(t *testing.T) {
	path := filepath.Join(t.TempDir(), "directory.json")
	run := func(input string, args ...string) any {
		t.Helper()
		out, err := DirectoryCommand(path, args, strings.NewReader(input))
		if err != nil {
			t.Fatal(args, err)
		}
		return out
	}
	run(`{
		"users":[{"id":"a","nickname":"XXX XX","access":"write"},{"id":"b","nickname":"XXX XX"}],
		"teams":[{"id":"team","name":"営業","members":["a","b"]}],
		"groups":[{"id":"group","name":"掲載","members":["a"]}]
	}`, "directory", "import")
	run(`{"id":"a","nickname":"XX XXX","email":"sky@example.invalid","jobs":["営業","企画"]}`, "user", "save")
	a := run("", "user", "show", "a").(directory.User)
	if a.Nickname != "XX XXX" || a.Email != "sky@example.invalid" || a.Access != "write" || len(a.Jobs) != 2 {
		t.Fatal(a)
	}
	b := run("", "user", "show", "b").(directory.User)
	if b.Nickname != "XXX XX" || b.Access != "read" {
		t.Fatal(b)
	}
	run(`{"id":"a","nickname":"XX XXX","access":"read"}`, "user", "save")
	run(`{"id":"c","nickname":"X XX","access":"write"}`, "user", "save")
	exported := run("", "directory", "export").(directory.Directory)
	if len(exported.Users) != 3 || exported.Users[0].Access != "read" || exported.Users[2].Access != "write" ||
		len(exported.Teams) != 1 || !reflect.DeepEqual(exported.Teams[0].Members, []string{"a", "b"}) ||
		len(exported.Groups) != 1 || !reflect.DeepEqual(exported.Groups[0].Members, []string{"a"}) {
		t.Fatal(exported)
	}
	backup, err := json.Marshal(exported)
	if err != nil {
		t.Fatal(err)
	}
	run(`{"users":[{"id":"other","nickname":"別"}]}`, "directory", "import")
	if _, err := DirectoryCommand(path, []string{"user", "show", "a"}, nil); err == nil {
		t.Fatal("removed user is still present")
	}
	run(string(backup), "directory", "import")
	if restored := run("", "directory", "export"); !reflect.DeepEqual(restored, exported) {
		t.Fatal(restored)
	}
	if _, err := DirectoryCommand(path, []string{"user", "save", "extra"}, nil); !errors.Is(err, errUsage) {
		t.Fatal(err)
	}
}
