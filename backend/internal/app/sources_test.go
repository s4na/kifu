package app

import (
	"bytes"
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/s4na/kifu/internal/account"
	"github.com/s4na/kifu/internal/directory"
	"github.com/s4na/kifu/internal/directory/jsonfile"
	"github.com/s4na/kifu/internal/googleworkspace"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

func testServices(t *testing.T) Services {
	t.Helper()
	db, err := sqlite.Open(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	return New(db)
}

func TestJSONWorkspaceAndPersonalIsolation(t *testing.T) {
	dir := t.TempDir()
	cfg := []byte(`auth: {password: true}
directory:
  source: json
  logins: {one: u1, two: u2}
`)
	s := testServices(t)
	if err := s.ConfigureAt("test", cfg, dir, "web"); err == nil {
		t.Fatal("missing JSON roster was accepted")
	}
	path, err := JSONDirectoryPath("test", cfg, dir)
	if err != nil {
		t.Fatal(err)
	}
	data := `{"users":[{"id":"u1","nickname":"XXX XX","access":"write"},{"id":"u2","nickname":"X XX"}],
"teams":[{"id":"dev","name":"開発","members":["u1"]}],"groups":[{"id":"teamwork","name":"連携","members":["u1","u2"]}]}`
	if _, err := jsonfile.ImportJSON(path, strings.NewReader(data)); err != nil {
		t.Fatal(err)
	}
	if err := s.ConfigureAt("test", cfg, dir, "web"); err != nil {
		t.Fatal(err)
	}
	if s.Config.DirectorySource != "json" || s.Config.Workspace != "team" || !s.ReadOnly("u2") || s.ReadOnly("u1") ||
		len(s.Config.Directory.Teams) != 1 || len(s.Config.Directory.Groups) != 1 {
		t.Fatal(s.Config)
	}
	if _, err := jsonfile.SaveJSONUser(path, strings.NewReader(`{"id":"u1","nickname":"XX XXX","access":"read"}`)); err != nil {
		t.Fatal(err)
	}
	if err := s.ConfigureAt("test", cfg, dir, "web"); err != nil || !s.ReadOnly("u1") {
		t.Fatal("access not reloaded", err)
	}
	if _, err := jsonfile.ImportJSON(path, strings.NewReader(`{"users":[{"id":"u2","nickname":"X XX"}]}`)); err != nil {
		t.Fatal(err)
	}
	if err := s.ConfigureAt("test", cfg, dir, "web"); err != nil {
		t.Fatal(err)
	}
	if _, ok := s.MemberID(account.User{Handle: "one"}); ok {
		t.Fatal("removed user still has access")
	}
	if err := s.ConfigureAt("personal", cfg, dir, "web"); err != nil {
		t.Fatal(err)
	}
	if s.Auth.Password || s.Config.Workspace != "personal" || s.Config.Directory != nil ||
		s.Config.DirectorySource != "" || len(s.Config.Users) != 1 || s.Config.Users[0] != "自分" || s.Collaboration.Enabled || s.logins != nil {
		t.Fatal("shared settings used in personal mode")
	}
	if _, err := JSONDirectoryPath("personal", cfg, dir); err == nil {
		t.Fatal("personal mode allowed directory operations")
	}
}

func TestInvalidSourceNeverFallsBackToLocalAccounts(t *testing.T) {
	s := testServices(t)
	for _, cfg := range []string{
		"directory: {source: unsupported}",
		"directory: {source: json, logins: {one: u1}}",
		"auth: {password: true}\ndirectory: {source: json}",
		"auth: {password: true}\ndirectory: {source: google, logins: {one: u1}, google: {all: true}, files: [other.json]}",
		"directory: {users: [{id: u1, nickname: XXX XX, access: read}]}",
		"auth: {password: true}\ndirectory: {source: google, logins: {one: u1}, google: {all: true}, access: {u1: admin}}",
	} {
		if err := s.ConfigureAt("test", []byte(cfg), t.TempDir(), "web"); err == nil {
			t.Fatal("accepted invalid config", cfg)
		}
	}
}

func TestGoogleWebAndOfflineClients(t *testing.T) {
	dir := t.TempDir()
	const cfg = `auth: {password: true}
directory:
  source: google
  logins: {one: "google:1", two: "google:2"}
  access: {"google:1": write}
  google: {teams: [sales]}
`
	if _, err := JSONDirectoryPath("test", []byte(cfg), dir); err == nil {
		t.Fatal("Google roster allowed JSON writes")
	}
	token := filepath.Join(dir, "google-access-token")
	if err := os.WriteFile(token, []byte("test-only\n"), 0600); err != nil {
		t.Fatal(err)
	}
	opts := googleworkspace.Options{Teams: []string{"sales"}}
	fake := func(ctx context.Context, o googleworkspace.Options, key string) (directory.Directory, error) {
		if _, set := ctx.Deadline(); !set || key != "test-only" || len(o.Teams) != 1 || o.Teams[0] != "sales" {
			t.Fatal("invalid Google request")
		}
		return directory.Directory{
			Users: []directory.User{{ID: "google:1", Nickname: "XXX XX"}, {ID: "google:2", Nickname: "X XX"}},
			Teams: []directory.Group{{ID: "google:sales", Name: "営業", Members: []string{"google:1"}}},
		}, nil
	}
	if _, err := googleDirectory(dir, "web", opts, fake); err != nil {
		t.Fatal(err)
	}
	failed := func(context.Context, googleworkspace.Options, string) (directory.Directory, error) {
		return directory.Directory{}, errors.New("offline")
	}
	if _, err := googleDirectory(dir, "web", opts, failed); err == nil {
		t.Fatal("started the web server from an old roster")
	}
	cache, err := os.ReadFile(filepath.Join(dir, "google-cache.json"))
	if err != nil || bytes.Contains(cache, []byte("test-only")) {
		t.Fatal("missing cache or credentials written to cache", err)
	}
	if err := os.Remove(token); err != nil {
		t.Fatal(err)
	}
	s := testServices(t)
	for _, client := range []string{"cli", "mcp"} {
		if err := s.ConfigureAt("test", []byte(cfg), dir, client); err != nil {
			t.Fatal(err)
		}
		if s.Config.DirectorySource != "google" || s.ReadOnly("google:1") || !s.ReadOnly("google:2") {
			t.Fatal(s.Config)
		}
		if err := s.ConfigureAt("test", []byte(strings.Replace(cfg, "[sales]", "[other]", 1)), dir, client); err == nil {
			t.Fatal("used cache with a different selection")
		}
	}
	if err := s.ConfigureAt("test", []byte(cfg), dir, "web"); err == nil {
		t.Fatal("web server started without a token")
	}
}
