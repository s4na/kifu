package http

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/s4na/kifu/internal/app"
	"github.com/s4na/kifu/internal/domain/item"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

func TestCollaboration(t *testing.T) {
	db, err := sqlite.Open(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	s := app.New(db)
	if err := s.Configure("test", nil); err != nil {
		t.Fatal(err)
	}
	h := routes(s, fstest.MapFS{}, "test", "7412", t.TempDir())
	token := func(id string) string { return strings.Repeat(id, 40) }
	request := func(path, user string, in signalRequest, status int) string {
		t.Helper()
		data, _ := json.Marshal(in)
		r := httptest.NewRequest(http.MethodPost, "http://localhost:7412/api/"+path, strings.NewReader(string(data)))
		if path == "config" {
			r.Method = http.MethodGet
		}
		r.Header.Set("Content-Type", "application/json")
		if user != "" {
			r.SetBasicAuth(user, token(user))
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != status {
			t.Fatalf("%s: %d %s", path, w.Code, w.Body)
		}
		return w.Body.String()
	}
	const endpoint = "collaboration"
	req := signalRequest{Action: "join", Issue: 1, Version: 1}
	request(endpoint, "", req, 405)
	if err := s.Configure("test", []byte("collaboration: {enabled: true}")); err == nil {
		t.Fatal("missing credentials accepted")
	}
	hash := func(id string) string { return fmt.Sprintf("%x", sha256.Sum256([]byte(token(id)))) }
	config := fmt.Sprintf("collaboration:\n  enabled: true\n  members:\n    a: %s\n    b: %s\n", hash("a"), hash("b"))
	if err := s.Configure("test", []byte(config)); err != nil {
		t.Fatal(err)
	}
	h = routes(s, fstest.MapFS{}, "test", "7412", t.TempDir())
	request("config", "", req, 401)
	request(endpoint, "x", req, 401)
	body := request("config", "a", req, 200)
	if !strings.Contains(body, `"collaboration":true`) || strings.Contains(body, hash("a")) {
		t.Fatal("unexpected public config")
	}
	request(endpoint, "a", req, 409)
	i, err := s.Items.Save(item.Item{Kind: "issue", Title: "テスト"})
	if err != nil {
		t.Fatal(err)
	}
	req.Issue, req.Version = i.ID, i.Version
	var joined roster
	if err := json.Unmarshal([]byte(request(endpoint, "a", req, 200)), &joined); err != nil || joined.Session == "" {
		t.Fatal(err)
	}
	request(endpoint, "a", req, 409)
	other := request(endpoint, "b", req, 200)
	if strings.Contains(other, joined.Session) || !strings.Contains(other, joined.ID) {
		t.Fatal("invalid peer list")
	}
	req.Action = "poll"
	req.Session = joined.Session
	request(endpoint, "b", req, 403)
	req.Issue++
	request(endpoint, "a", req, 403)
	req.Issue--
	req.Action = "offer"
	req.To = joined.ID
	request(endpoint, "a", req, 400)
	req.Action = "leave"
	request(endpoint, "a", req, 200)
	req.Action = "poll"
	request(endpoint, "a", req, 403)
}
