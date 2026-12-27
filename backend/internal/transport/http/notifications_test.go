package http

import (
	"crypto/sha256"
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/s4na/kifu/internal/app"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

func TestNotificationIdentity(t *testing.T) {
	db, err := sqlite.Open(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	s := app.New(db)
	config := fmt.Sprintf(`collaboration:
  enabled: true
  members: {a: "%x", b: "%x"}
directory:
  users: [{id: "google:1", nickname: ＸＸＸ　ＸＸ}, {id: "google:2", nickname: Ｘ　ＸＸ}]
  logins: {a: "google:1", b: "google:2"}
`, sha256.Sum256([]byte(strings.Repeat("a", 40))), sha256.Sum256([]byte(strings.Repeat("b", 40))))
	if err := s.Configure("test", []byte(config)); err != nil {
		t.Fatal(err)
	}
	h := routes(s, fstest.MapFS{}, "test", "7412", t.TempDir())
	post := func(user, path, body string, status int, part string) {
		t.Helper()
		r := httptest.NewRequest(http.MethodPost, "http://localhost:7412/api/"+path, strings.NewReader(body))
		r.SetBasicAuth(user, strings.Repeat(user, 40))
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != status || !strings.Contains(w.Body.String(), part) {
			t.Fatalf("%s: %d %s", path, w.Code, w.Body.String())
		}
	}
	post("a", "save", `{"kind":"issue","title":"確認"}`, 200, `"id":1`)
	post("a", "comment", `{"item_id":1,"body":"連絡","author_id":"google:2"}`, 400, "")
	post("a", "comment", `{"item_id":1,"body":"@{user:google:2} 連絡"}`, 200, `"author_id":"google:1"`)
	post("a", "notifications", `{"recipient_id":"google:2"}`, 400, "")
	post("a", "notifications", `{}`, 200, `"unread":0`)
	post("b", "notifications", `{}`, 200, `"unread":1`)
	post("a", "notifications/read", `{"id":1}`, 400, "")
	post("b", "notifications/read", `{"id":1}`, 200, `"unread":0`)
	post("a", "review", `{"issue_id":1,"question":"公開？","reviewer_id":"google:2","requester_id":"google:2"}`, 400, "")
	post("a", "review", `{"issue_id":1,"question":"公開？","reviewer_id":"google:2"}`, 200, `"requester_id":"google:1"`)
	post("a", "review/answer", `{"id":1,"answer":"approve","answerer_id":"google:2"}`, 400, "")
	post("a", "review/answer", `{"id":1,"answer":"approve"}`, 400, "")
	post("b", "review/answer", `{"id":1,"answer":"approve"}`, 200, `"answerer_id":"google:2"`)
	post("a", "notifications", `{}`, 200, `"kind":"answer"`)
}
