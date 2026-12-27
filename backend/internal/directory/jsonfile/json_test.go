package jsonfile

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestJSONImportRejectsAmbiguousOrInvalidRostersBeforeReplacing(t *testing.T) {
	path := filepath.Join(t.TempDir(), "directory.json")
	original := []byte(`{"users":[{"id":"a","nickname":"XXX XX","access":"write"}]}`)
	if err := os.WriteFile(path, original, 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := SaveJSONUser(path, strings.NewReader(`{"id":"a","nickname":"X XX","access":""}`)); err == nil {
		t.Fatal("empty access was treated as an omitted grant")
	}
	if b, err := os.ReadFile(path); err != nil || !bytes.Equal(original, b) {
		t.Fatal("invalid user update replaced the roster")
	}
	for _, invalid := range []string{
		`{"users":[]}`,
		`{"users":[{"id":"a","nickname":"XXX XX"},{"id":"a","nickname":"X XX"}]}`,
		`{"users":[{"id":"a","nickname":"XXX XX"}],"teams":[{"id":"t","name":"制作","members":["unknown"]}]}`,
		`{"users":[{"id":"a","nickname":"XXX XX"}],"groups":[{"id":"g","name":"制作","owner":""}]}`,
		`{"users":[{"id":"a","nickname":"XXX XX"}],"teams":[{"id":"t","name":"制作","version":0}]}`,
		`{"users":[{"id":"a","nickname":"XXX XX","unlinked":false}]}`,
		`{"users":[{"id":"a","nickname":"XXX XX","name":"unknown"}]}`,
		`{"users":[{"id":"a","nickname":"XXX XX","Access":"write"}]}`,
		`{"users":[{"id":"a","nickname":"XXX XX","access":"read","access":"write"}]}`,
		`{"users":[{"id":"a","nickname":"XXX XX","access":"admin"}]}`,
		`{"users":[{"id":"a","nickname":"XXX XX","access":""}]}`,
		`{"users":[{"id":"a","nickname":"XXX XX","access":null}]}`,
		string(original) + `{}`,
		string(original) + "junk",
		"{users: [{id: a, nickname: XXX XX}]}",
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
	if _, err := SaveJSONUser(path, strings.NewReader(`{"id":"a","nickname":"XXX XX"}`)); err != nil {
		t.Fatal(err)
	}
	if info, err := os.Stat(path); err != nil || info.Mode().Perm() != 0600 {
		t.Fatal(info, err)
	}
	if _, err := SaveJSONUser(path, strings.NewReader(`{"id":"a","nickname":"XXX XX","email":"invalid"}`)); err == nil {
		t.Fatal("invalid profile accepted")
	}
	d, err := ReadJSON(path)
	if err != nil || len(d.Users) != 1 || d.Users[0].Access != "read" || d.Users[0].Email != "" {
		t.Fatal(d, err)
	}
	if err := os.WriteFile(path, []byte("{"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := SaveJSONUser(path, strings.NewReader(`{"id":"b","nickname":"X XX"}`)); err == nil {
		t.Fatal("treated a damaged roster as empty")
	}
	if b, err := os.ReadFile(path); err != nil || string(b) != "{" {
		t.Fatal(string(b), err)
	}
}
