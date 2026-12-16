package directory

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestJSONImportRejectsAmbiguousOrInvalidRostersBeforeReplacing(t *testing.T) {
	path := filepath.Join(t.TempDir(), "directory.json")
	original := []byte(`{"users":[{"id":"a","nickname":"青","access":"write"}]}`)
	if err := os.WriteFile(path, original, 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := SaveJSONUser(path, strings.NewReader(`{"id":"a","nickname":"緑","access":""}`)); err == nil {
		t.Fatal("empty access was treated as an omitted grant")
	}
	if b, err := os.ReadFile(path); err != nil || !bytes.Equal(original, b) {
		t.Fatal("invalid user update replaced the roster")
	}
	for _, invalid := range []string{
		`{"users":[]}`,
		`{"users":[{"id":"a","nickname":"青"},{"id":"a","nickname":"緑"}]}`,
		`{"users":[{"id":"a","nickname":"青"}],"teams":[{"id":"t","name":"制作","members":["unknown"]}]}`,
		`{"users":[{"id":"a","nickname":"青"}],"groups":[{"id":"g","name":"制作","owner":""}]}`,
		`{"users":[{"id":"a","nickname":"青"}],"teams":[{"id":"t","name":"制作","version":0}]}`,
		`{"users":[{"id":"a","nickname":"青","unlinked":false}]}`,
		`{"users":[{"id":"a","nickname":"青","name":"unknown"}]}`,
		`{"users":[{"id":"a","nickname":"青","Access":"write"}]}`,
		`{"users":[{"id":"a","nickname":"青","access":"read","access":"write"}]}`,
		`{"users":[{"id":"a","nickname":"青","access":"admin"}]}`,
		`{"users":[{"id":"a","nickname":"青","access":""}]}`,
		`{"users":[{"id":"a","nickname":"青","access":null}]}`,
		string(original) + `{}`,
		string(original) + "junk",
		"{users: [{id: a, nickname: 青}]}",
	} {
		if _, err := ImportJSON(path, strings.NewReader(invalid)); err == nil {
			t.Fatalf("unexpected import of %q", invalid)
		}
		if b, err := os.ReadFile(path); err != nil || !bytes.Equal(original, b) {
			t.Fatalf("prior roster replaced after %q: %s %v", invalid, b, err)
		}
	}
}

func TestSaveJSONUserKeepsThePreviousRosterOnFailure(t *testing.T) {
	path := filepath.Join(t.TempDir(), "directory.json")
	if _, err := SaveJSONUser(path, strings.NewReader(`{"id":"a","nickname":"青"}`)); err != nil {
		t.Fatal(err)
	}
	if info, err := os.Stat(path); err != nil || info.Mode().Perm() != 0600 {
		t.Fatal(info, err)
	}
	if _, err := SaveJSONUser(path, strings.NewReader(`{"id":"a","nickname":"青","email":"invalid"}`)); err == nil {
		t.Fatal("invalid profile accepted")
	}
	d, err := ReadJSON(path)
	if err != nil || len(d.Users) != 1 || d.Users[0].Access != "read" || d.Users[0].Email != "" {
		t.Fatal(d, err)
	}
	if err := os.WriteFile(path, []byte("{"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := SaveJSONUser(path, strings.NewReader(`{"id":"b","nickname":"緑"}`)); err == nil {
		t.Fatal("treated a damaged roster as empty")
	}
	if b, err := os.ReadFile(path); err != nil || string(b) != "{" {
		t.Fatal(string(b), err)
	}
}
