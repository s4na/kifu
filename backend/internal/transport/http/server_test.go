package http

import (
	"encoding/json"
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

func TestCompletionAcrossSaveAndMove(t *testing.T) {
	db, err := sqlite.Open(filepath.Join(t.TempDir(), "web.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	handler := routes(app.New(db), fstest.MapFS{}, "test", "7412", t.TempDir())
	request := func(path, body string) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(http.MethodPost, "http://127.0.0.1:7412/api/"+path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, req)
		return w
	}
	post := func(path, body string, out any) {
		t.Helper()
		w := request(path, body)
		if w.Code != 200 {
			t.Fatalf("%s: %d %s", path, w.Code, w.Body.String())
		}
		if out != nil {
			if err := json.Unmarshal(w.Body.Bytes(), out); err != nil {
				t.Fatal(err)
			}
		}
	}
	var created item.Item
	post("save", `{"kind":"issue","title":"A","status":"done"}`, &created)
	if created.CompletedAt == "" {
		t.Fatal("missing completion timestamp")
	}
	post("save", `{"kind":"issue","title":"B","status":"done"}`, nil)
	post("move", `{"id":1,"version":1,"status":"done","before_id":2}`, nil)
	var rows []item.Item
	post("list", `{"id":1}`, &rows)
	if len(rows) != 1 || rows[0].BoardOrder != 1 || rows[0].CompletedAt != created.CompletedAt {
		t.Fatalf("reorder changed completion: %+v", rows)
	}
	for _, body := range []string{
		`{"id":1,"kind":"issue","title":"no version"}`,
		`{"id":1,"version":1,"kind":"issue","title":"stale"}`,
	} {
		w := request("save", body)
		if w.Code != http.StatusConflict {
			t.Fatalf("expected conflict, got %d: %s", w.Code, w.Body.String())
		}
	}
	post("move", `{"id":1,"version":2,"status":"todo"}`, nil)
	var reopened item.Item
	post("save", `{"id":1,"version":3,"kind":"issue","title":"A","status":"todo","completed_at":"stale"}`, &reopened)
	if reopened.CompletedAt != "" || reopened.CreatedAt != created.CreatedAt {
		t.Fatalf("unexpected timestamps: %+v", reopened)
	}
}

func TestPageRoutes(t *testing.T) {
	db, err := sqlite.Open(filepath.Join(t.TempDir(), "pages.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	services := app.New(db)
	files := fstest.MapFS{"index.html": {Data: []byte(`<title>棋譜</title><script type="module" src="/app.js"></script><div id="app"></div>`)}}
	handler := routes(services, files, "test", "7412", t.TempDir())
	get := func(path string, code int) string {
		t.Helper()
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, httptest.NewRequest("GET", "http://localhost:7412"+path, nil))
		if w.Code != code {
			t.Fatalf("%s: %d", path, w.Code)
		}
		if code == 302 {
			return w.Header().Get("Location")
		}
		return w.Body.String()
	}
	home := get("/", 200)
	if !strings.Contains(home, "<noscript><main>") || !strings.Contains(home, "</main></noscript>") {
		t.Fatal("fallback markup would flash before the app loads")
	}
	if !strings.Contains(home, `"screen":"dashboard"`) {
		t.Fatal("dashboard missing")
	}
	for _, path := range []string{"/issues", "/?mode=kanban", "/?q=status:todo"} {
		if !strings.Contains(get(path, 200), `"screen":"list"`) {
			t.Fatal(path)
		}
	}
	if !strings.Contains(home, `"pending":[]`) || !strings.Contains(home, `type="module" blocking="render"`) {
		t.Fatal("workspace should paint with pending counts on the first frame")
	}
	if !strings.Contains(home, `"items":[]`) {
		t.Fatal("empty list missing")
	}
	_, err = services.Items.Save(item.Item{Kind: "issue", Title: "</script><script>alert(1)</script>", Body: "<body>"})
	if err != nil {
		t.Fatal(err)
	}
	page := get("/issues/1", 200)
	_, data, _ := strings.Cut(page, `id="page">`)
	data, _, _ = strings.Cut(data, "</script>")
	if !json.Valid([]byte(data)) || strings.Contains(page, "<script>alert") || !strings.Contains(page, "&lt;body&gt;") {
		t.Fatal("unsafe document or missing detail")
	}
	modal := get("/reviews/history?from=%2Fissues%3Fmode%3Dkanban", 200)
	if !strings.Contains(modal, `"screen":"reviews"`) || !strings.Contains(modal, `"issues":[1]`) || !strings.Contains(modal, `"mode":"kanban"`) {
		t.Fatal("review modal lost its board")
	}
	if get("/?issue=1", 302) != "/issues/1" {
		t.Fatal("legacy link")
	}
	for _, path := range []string{"/issues", "/issues/new", "/reviews/history", "/activity", "/settings/sprints", "/search", "/archive"} {
		get(path, 200)
	}
	for _, path := range []string{"/issues/2", "/projects/1", "/reviews/2", "/views/0", "/issues/invalid"} {
		get(path, 404)
	}
}
