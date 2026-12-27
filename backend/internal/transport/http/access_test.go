package http

import (
	"crypto/rand"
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
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

func TestReadOnlyMember(t *testing.T) {
	for _, auth := range []string{"password", "token"} {
		t.Run(auth, func(t *testing.T) {
			db, err := sqlite.Open(filepath.Join(t.TempDir(), "access.db"))
			if err != nil {
				t.Fatal(err)
			}
			defer db.Close()
			s := app.New(db)
			secrets := map[string]string{"reader": rand.Text() + rand.Text(), "writer": rand.Text() + rand.Text()}
			config := `directory:
  users: [{id: first, nickname: XXX XX, access: read}, {id: second, nickname: X XX, access: write}]
  logins: {reader: first, writer: second}
collaboration:
  enabled: true
  transport: websocket
`
			if auth == "password" {
				config += "auth: {password: true}\n"
				for handle, secret := range secrets {
					if _, err := s.Accounts.SetPassword(handle, secret); err != nil {
						t.Fatal(err)
					}
				}
			} else {
				config += fmt.Sprintf("  members: {reader: \"%x\", writer: \"%x\"}\n",
					sha256.Sum256([]byte(secrets["reader"])), sha256.Sum256([]byte(secrets["writer"])))
			}
			if err := s.Configure("test", []byte(config)); err != nil {
				t.Fatal(err)
			}
			files := fstest.MapFS{"index.html": {Data: []byte(`<div id="app"></div>`)}}
			h := routes(s, files, "test", "7412", t.TempDir())
			request := func(handle, path, body string, status int) string {
				t.Helper()
				method := http.MethodPost
				if body == "" {
					method = http.MethodGet
				}
				r := httptest.NewRequest(method, "http://localhost:7412"+path, strings.NewReader(body))
				r.SetBasicAuth(handle, secrets[handle])
				r.Header.Set("Content-Type", "application/json")
				w := httptest.NewRecorder()
				h.ServeHTTP(w, r)
				if w.Code != status {
					t.Fatalf("%s %s as %s: got %d, want %d: %s", method, path, handle, w.Code, status, w.Body)
				}
				return w.Body.String()
			}
			var cfg app.Config
			if err := json.Unmarshal([]byte(request("reader", "/api/config", "", 200)), &cfg); err != nil {
				t.Fatal(err)
			}
			if cfg.Me != "first" || cfg.Workspace != "team" || !cfg.ReadOnly || cfg.Collaboration {
				t.Errorf("me=%q workspace=%q read_only=%t collaboration=%t", cfg.Me, cfg.Workspace, cfg.ReadOnly, cfg.Collaboration)
			}
			request("writer", "/api/save", `{"kind":"issue","title":"掲載"}`, 200)
			if page := request("reader", "/issues/1", "", 200); !strings.Contains(page, `"read_only":true`) || !strings.Contains(page, "掲載") {
				t.Fatal("viewer issue page is missing its access settings or content")
			}
			request("writer", "/api/comment", `{"item_id":1,"body":"@{user:first} お知らせ"}`, 200)
			if inbox := request("reader", "/api/notifications/read", `{"id":1}`, 200); !strings.Contains(inbox, `"unread":0`) {
				t.Fatal(inbox)
			}
			request("writer", "/api/review", `{"issue_id":1,"question":"公開？","reviewer_id":"first"}`, 400)
			request("writer", "/api/review", `{"issue_id":1,"question":"公開？"}`, 200)
			request("reader", "/api/review/answer", `{"id":1,"answer":"approve"}`, 403)
			request("writer", "/api/review/answer", `{"id":1,"answer":"approve"}`, 200)
			request("reader", "/api/collaboration/socket", "", 403)
			for _, path := range []string{"collaboration", "voice", "chat", "images/issues", "group", "calendar/save", "scoped-view/save", "comment", "sprints", "undo"} {
				request("reader", "/api/"+path, "{}", 403)
			}
			for _, path := range []string{"/members", "/calendars", "/settings"} {
				if page := request("reader", path, "", 200); !strings.Contains(page, `"read_only":true`) || !strings.Contains(page, `"screen":"`+path[1:]+`"`) {
					t.Errorf("wrong screen or access on %s", path)
				}
			}
			request("reader", "/api/calendars", "{}", 200)
			request("reader", "/api/calendar/holidays", `{"year":2027}`, 200)
			request("reader", "/api/recurrence/preview", `{"due":"2027-01-08","recurrence":"business"}`, 200)
			const edit = `{"id":1,"version":1,"kind":"issue","title":"掲載済み"}`
			request("reader", "/api/save", edit, 403)
			request("writer", "/api/save", edit, 200)
			if list := request("reader", "/api/list", `{"kind":"issue"}`, 200); !strings.Contains(list, `"title":"掲載済み"`) {
				t.Fatal(list)
			}
		})
	}
}
