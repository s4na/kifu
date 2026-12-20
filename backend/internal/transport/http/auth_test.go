package http

import (
	"crypto/rand"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"testing/fstest"

	"github.com/s4na/kifu/internal/account"
	"github.com/s4na/kifu/internal/app"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

func TestPasswordAndExternalIdentities(t *testing.T) {
	db, err := sqlite.Open(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	s := app.New(db)
	initServer := func(config string) http.Handler {
		t.Helper()
		if err := s.Configure("test", []byte(config)); err != nil {
			t.Fatal(err)
		}
		return routes(s, fstest.MapFS{}, "test", "7412", t.TempDir())
	}
	h := initServer("")
	check := func(url, secret string, status int) {
		t.Helper()
		req := httptest.NewRequest("GET", url+"/api/config", nil)
		if secret != "" {
			req.SetBasicAuth("editor", secret)
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, req)
		if w.Code == http.StatusOK {
			var cfg app.Config
			if err := json.Unmarshal(w.Body.Bytes(), &cfg); err != nil || cfg.BrowserDictation != (url == "https://kifu.example.org") {
				t.Fatalf("unexpected browser dictation setting for %s: %t, %v", url, cfg.BrowserDictation, err)
			}
		}
		if w.Code != status {
			t.Fatalf("status %d, want %d", w.Code, status)
		}
	}
	const local = "http://localhost:7412"
	const external = "https://kifu.example.org"
	check(local, "", 200)
	check(external, "", 403)
	h = initServer("auth:\n  password: true\n  host: kifu.example.org\n")
	check(local, "", 401)
	check("http://kifu.example.org", "", 403)
	secret := rand.Text()
	u, err := s.Accounts.SetPassword("editor", secret)
	if err != nil {
		t.Fatal(err)
	}
	check(external, secret, 200)
	chat := httptest.NewRequest("POST", external+"/api/chat", nil)
	chat.SetBasicAuth("editor", secret)
	w := httptest.NewRecorder()
	h.ServeHTTP(w, chat)
	if w.Code != http.StatusNotFound {
		t.Fatalf("cloud exposed local chat: %d", w.Code)
	}
	check(external, rand.Text(), 401)
	another, err := s.Accounts.SetPassword("second", rand.Text())
	if err != nil {
		t.Fatal(err)
	}
	identities := []account.Identity{{Provider: "oidc", Issuer: "https://one.example.org", Subject: "123"}, {Provider: "oidc", Issuer: "https://two.example.org", Subject: "123"}, {Provider: "other", Issuer: "https://two.example.org", Subject: "123"}}
	for _, identity := range identities {
		if err := s.Accounts.LinkIdentity(u.ID, identity); err != nil {
			t.Fatal(err)
		}
		if err := s.Accounts.LinkIdentity(another.ID, identity); err == nil {
			t.Fatal("identity was reassigned")
		}
	}
	replacement := rand.Text()
	rotated, err := s.Accounts.SetPassword("editor", replacement)
	if err != nil || rotated != u {
		t.Fatal("rotation changed the user", err)
	}
	check(external, secret, 401)
	check(external, replacement, 200)
	for _, identity := range identities {
		if got, err := s.Accounts.ResolveIdentity(identity); err != nil || got != u {
			t.Fatal("lost linked identity", err)
		}
	}
}
