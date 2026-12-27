package http

import (
	"crypto/rand"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/s4na/kifu/internal/app"
	"github.com/s4na/kifu/internal/directory"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

func TestRosterIdentityAndGroupOwnership(t *testing.T) {
	db, err := sqlite.Open(filepath.Join(t.TempDir(), "directory.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	s := app.New(db)
	secret := rand.Text()
	for _, handle := range []string{"member1", "member2", "unmapped"} {
		if _, err := s.Accounts.SetPassword(handle, secret); err != nil {
			t.Fatal(err)
		}
	}
	const config = `auth: {password: true}
directory:
  users:
    - {id: 'google:1', nickname: XXX XX, email: blue@example.org}
    - {id: 'google:2', nickname: XXX XX, email: other@example.org}
    - {id: 'google:3', nickname: XXXX XXX}
  logins: {member1: 'google:1', member2: 'google:2'}
`
	var h http.Handler
	start := func(cfg string) {
		t.Helper()
		if err := s.Configure("test", []byte(cfg)); err != nil {
			t.Fatal(err)
		}
		h = routes(s, fstest.MapFS{}, "test", "7412", t.TempDir())
	}
	request := func(user, path, body string, want int) string {
		t.Helper()
		method := http.MethodPost
		if body == "" {
			method = http.MethodGet
		}
		r := httptest.NewRequest(method, "http://localhost:7412/api/"+path, strings.NewReader(body))
		r.SetBasicAuth(user, secret)
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("%s: %d %s", path, w.Code, w.Body.String())
		}
		return w.Body.String()
	}
	start(config)
	request("unmapped", "config", "", 403)
	request("member1", "nickname", `{"nickname":"XX XXX","id":"google:2"}`, 400)
	request("member1", "nickname", `{"nickname":"XX XXX"}`, 200)
	request("member1", "save", `{"kind":"issue","title":"掲載","assignments":[{"user":"google:1","actual_hours":2}]}`, 200)
	request("member1", "group", `{"name":"制作","members":["absent"]}`, 400)
	request("member1", "review", `{"issue_id":1,"question":"公開？","reviewer_id":"google:3"}`, 400)
	var group directory.Group
	if err := json.Unmarshal([]byte(request("member1", "group", `{"name":"制作","members":["google:2"]}`, 200)), &group); err != nil {
		t.Fatal(err)
	}
	if group.Owner != "google:1" || !strings.HasPrefix(group.ID, "temp:") {
		t.Fatal(group)
	}
	update := fmt.Sprintf(`{"id":%q,"name":"制作","version":1,"members":["google:1","google:2"]}`, group.ID)
	request("member2", "group", update, 409)
	request("member1", "group", update, 200)
	request("member1", "group", update, 409)
	start(strings.Replace(config, "blue@example.org", "new@example.org", 1))
	public := request("member2", "config", "", 200)
	if strings.Contains(public, "member1") || !strings.Contains(public, `"me":"google:2"`) || !strings.Contains(public, `"nickname":"XX XXX","email":"new@example.org"`) {
		t.Fatal(public)
	}
	if !strings.Contains(request("member1", "list", `{"query":"assignee:me"}`, 200), `"user":"google:1"`) {
		t.Fatal("lost assignment after nickname change")
	}
	if request("member2", "list", `{"query":"assignee:me"}`, 200) != "[]\n" {
		t.Fatal("another user's issue appeared in my tasks")
	}
	del := fmt.Sprintf(`{"id":%q,"version":2,"delete":true}`, group.ID)
	request("member2", "group", del, 409)
	request("member1", "group", del, 200)
	request("member1", "nickname", `{"nickname":""}`, 200)
	if strings.Contains(request("member2", "config", "", 200), `"nickname":"XX XXX"`) {
		t.Fatal("failed to restore directory nickname")
	}
	start(strings.Replace(config, "- {id: 'google:1', nickname: XXX XX, email: blue@example.org}", "", 1))
	request("member1", "config", "", 403)
	request("member2", "config", "", 200)
}

func TestExistingMemberCanAssignNewLocalAccountWithoutRestart(t *testing.T) {
	db, err := sqlite.Open(filepath.Join(t.TempDir(), "directory.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	s := app.New(db)
	secret := rand.Text()
	if _, err := s.Accounts.SetPassword("first", secret); err != nil {
		t.Fatal(err)
	}
	if err := s.Configure("test", []byte("auth: {password: true}\nusers: [original]")); err != nil {
		t.Fatal(err)
	}
	h := routes(s, fstest.MapFS{}, "test", "7412", t.TempDir())
	added, err := s.Accounts.SetPassword("second", secret)
	if err != nil {
		t.Fatal(err)
	}
	id := "local:" + added.ID
	for _, test := range []struct{ method, path, body string }{
		{"GET", "config", ""},
		{"POST", "save", fmt.Sprintf(`{"kind":"issue","title":"掲載","assignments":[{"user":%q}]}`, id)},
		{"POST", "group", fmt.Sprintf(`{"name":"制作","members":[%q]}`, id)},
	} {
		r := httptest.NewRequest(test.method, "http://localhost:7412/api/"+test.path, strings.NewReader(test.body))
		r.SetBasicAuth("first", secret)
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), id) {
			t.Fatalf("%s: %d %s", test.path, w.Code, w.Body.String())
		}
		if test.path == "config" && !strings.Contains(w.Body.String(), "original") {
			t.Fatal("legacy users missing")
		}
	}
}
