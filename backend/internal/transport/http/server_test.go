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
	"github.com/s4na/kifu/internal/item"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

func testAPI(t *testing.T) func(string, string) *httptest.ResponseRecorder {
	t.Helper()
	db, err := sqlite.Open(filepath.Join(t.TempDir(), "web.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	handler := routes(app.New(db), fstest.MapFS{}, "test", "7412", t.TempDir())
	return func(path, body string) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(http.MethodPost, "http://127.0.0.1:7412/api/"+path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, req)
		return w
	}
}

func TestCompletionAcrossSaveAndMove(t *testing.T) {
	request := testAPI(t)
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

func TestOverviewAndPartialUpdate(t *testing.T) {
	request := testAPI(t)
	post := func(path, body string) string {
		t.Helper()
		w := request(path, body)
		if w.Code != http.StatusOK {
			t.Fatalf("%s: %d %s", path, w.Code, w.Body.String())
		}
		return w.Body.String()
	}
	post("save", `{"kind":"issue","title":"親","body":"過去の本文"}`)
	post("save", `{"kind":"issue","parent_id":1,"title":"子","tags":["UI"],"body":"編集前","related_urls":["https://example.org"],"todos":[{"title":"準備"}]}`)
	post("archive", `{"id":1,"archived":true}`)
	if w := request("save", `{"kind":"issue","parent_id":1,"title":"別の子"}`); w.Code != http.StatusBadRequest {
		t.Fatalf("new child after archive: %d", w.Code)
	}
	overview := post("overview", `{"query":"under:1 tag:UI 子"}`)
	if strings.Contains(overview, `"body"`) || strings.Contains(overview, `"related_urls"`) {
		t.Fatal(overview)
	}
	var result item.Overview
	if err := json.Unmarshal([]byte(overview), &result); err != nil || len(result.Items) != 2 ||
		len(result.Issues) != 1 || result.Issues[0] != 2 || len(result.Items[1].Todos) != 1 {
		t.Fatalf("unexpected overview: %s, %v", overview, err)
	}
	if !strings.Contains(post("overview", `{}`), `"issues":[]`) ||
		!strings.Contains(post("overview", `{"query":""}`), `"issues":[2]`) {
		t.Fatal("omitted query must skip matching, empty query must include active issues")
	}
	saved := post("update", `{"id":2,"version":1,"status":"done"}`)
	if strings.Contains(saved, "編集前") || !strings.Contains(saved, `"version":2`) {
		t.Fatal(saved)
	}
	if w := request("update", `{"id":2,"version":1,"body":"古い版"}`); w.Code != http.StatusConflict {
		t.Fatalf("stale update: %d", w.Code)
	}
	post("update", `{"id":2,"version":2,"add_todo":"確認"}`)
	var rows []item.Item
	if err := json.Unmarshal([]byte(post("list", `{"id":2}`)), &rows); err != nil || len(rows) != 1 {
		t.Fatal(rows, err)
	}
	got := rows[0]
	if got.Body != "編集前" || len(got.RelatedURLs) != 1 || got.CompletedAt == "" || len(got.Todos) != 2 || got.Todos[1].Title != "確認" {
		t.Fatalf("partial update changed unrelated fields: %+v", got)
	}
	post("update", `{"id":2,"version":3,"body":"","tags":[],"parent_id":0}`)
	cleared := post("list", `{"id":2}`)
	for _, key := range []string{`"body"`, `"tags"`, `"parent_id"`} {
		if strings.Contains(cleared, key) {
			t.Fatalf("failed to clear %s: %s", key, cleared)
		}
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
	if !strings.Contains(home, `<h1>今日</h1>`) {
		t.Fatal("missing dashboard heading")
	}
	if !strings.Contains(home, `"screen":"dashboard"`) {
		t.Fatal("dashboard missing")
	}
	if !strings.Contains(home, `href="/chat"`) {
		t.Fatal("chat missing from the initial navigation")
	}
	for _, path := range []string{"/issues", "/?mode=kanban", "/?q=status:todo"} {
		if !strings.Contains(get(path, 200), `"screen":"list"`) {
			t.Fatal(path)
		}
	}
	if !strings.Contains(home, `"pending":[]`) || strings.Contains(home, `blocking="render"`) {
		t.Fatal("initial HTML should include pending counts without blocking paint")
	}
	if !strings.Contains(home, `"items":[]`) {
		t.Fatal("empty list missing")
	}
	_, err = services.Items.Save(item.Item{Kind: "issue", Title: "</script><script>alert(1)</script>", Body: "<body>", Status: "in_progress"})
	if err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{"/", "/issues", "/archive", "/search", "/issues/new"} {
		if strings.Contains(get(path, 200), `"body":`) {
			t.Errorf("%s includes the issue body", path)
		}
	}
	for _, path := range []string{"/", "/issues"} {
		html := get(path, 200)
		initial, fallback, ok := strings.Cut(html, "<noscript>")
		if !ok || !strings.Contains(initial, `<div id="app"></div>`) || strings.Contains(initial, "<nav") {
			t.Errorf("%s: expected an empty app without separate navigation", path)
		}
		if !strings.Contains(fallback, `href="/issues/1"`) || !strings.Contains(html, "&lt;script&gt;alert(1)") || strings.Contains(html, "<script>alert") {
			t.Errorf("%s: missing or unsafe fallback link", path)
		}
	}
	page := get("/issues/1", 200)
	_, data, _ := strings.Cut(page, `id="page">`)
	data, _, _ = strings.Cut(data, "</script>")
	if !json.Valid([]byte(data)) || strings.Count(data, `"body":`) != 1 || strings.Contains(page, "<script>alert") || !strings.Contains(page, "&lt;body&gt;") {
		t.Fatal("unsafe document or missing detail")
	}
	for path, screen := range map[string]string{"/chat": "chat", "/reviews": "reviews", "/reviews/history": "reviews", "/activity": "activity", "/settings": "settings", "/calendars": "calendars"} {
		doc := get(path+"?from=%2Fissues%3Fmode%3Dkanban", 200)
		if !strings.Contains(doc, `"screen":"`+screen+`"`) || !strings.Contains(doc, `"issues":[]`) || strings.Contains(doc, `"mode":"kanban"`) {
			t.Errorf("%s should not load the previous board", path)
		}
	}
	if get("/settings/sprints", 302) != "/settings" {
		t.Fatal("legacy sprint settings link")
	}
	get("/members", 404)
	if get("/?issue=1", 302) != "/issues/1" {
		t.Fatal("legacy link")
	}
	for _, path := range []string{"/issues", "/issues/new", "/reviews/history", "/activity", "/settings", "/calendars", "/search", "/archive"} {
		get(path, 200)
	}
	for _, path := range []string{"/issues/2", "/projects/1", "/reviews/2", "/views/0", "/issues/invalid"} {
		get(path, 404)
	}
	for n := 0; n < 43; n++ {
		if _, err := services.Items.Save(item.Item{Kind: "issue", Title: "追加", Status: "done", Body: "ページに含めない本文"}); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := services.Items.Archive(item.Archive{ID: 2, Archived: true}); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		url   string
		count int
		next  string
		want  int64
	}{
		{"/issues", 40, "", 42},
		{"/archive", 1, "", 0},
		{"/issues?mode=kanban", 16, "done", 18},
		{"/issues?q=status:done", 40, "", 43},
	} {
		html := get(tc.url, 200)
		_, data, _ := strings.Cut(html, `id="page">`)
		data, _, _ = strings.Cut(data, "</script>")
		var page document
		if err := json.Unmarshal([]byte(data), &page); err != nil || len(page.Items) != tc.count || page.Next[tc.next] != tc.want || strings.Contains(data, `"body":`) {
			t.Errorf("%s: count %d, next %v, err %v", tc.url, len(page.Items), page.Next, err)
		}
	}
	if !strings.Contains(get("/issues/44", 200), "ページに含めない本文") {
		t.Fatal("detail unavailable beyond first page")
	}

}

func TestManualListOrder(t *testing.T) {
	post := testAPI(t)
	for _, body := range []string{
		`{"kind":"project","title":"P"}`,
		`{"kind":"project","title":"Q"}`,
		`{"kind":"issue","title":"A","status":"todo"}`,
		`{"kind":"issue","title":"B","status":"todo"}`,
		`{"kind":"issue","title":"Child","parent_id":3,"status":"todo"}`,
		`{"kind":"issue","title":"C","status":"todo"}`,
	} {
		if w := post("save", body); w.Code != 200 {
			t.Fatal(w.Body.String())
		}
	}
	for _, body := range []string{`{"scope":"sidebar","id":1,"target":2,"after":true}`, `{"scope":"issues","id":6,"target":3}`} {
		if w := post("reorder", body); w.Code != 200 {
			t.Fatal(w.Body.String())
		}
	}
	for _, body := range []string{`{"scope":"issues","id":6,"target":3}`, `{"scope":"sidebar","id":2,"target":3}`} {
		if w := post("reorder", body); w.Code != 409 {
			t.Fatal(w.Code, w.Body.String())
		}
	}
	for body, want := range map[string]string{
		`{"mode":"navigation"}`:                "Q P",
		`{"mode":"list"}`:                      "C A Child B",
		`{"mode":"list","offset":2,"limit":2}`: "Child B",
		`{"mode":"list","sort":"id"}`:          "A Child B C",
		`{"mode":"kanban","status":"todo"}`:    "A B Child C",
	} {
		w := post("browse", body)
		var page item.Page
		if err := json.Unmarshal(w.Body.Bytes(), &page); err != nil {
			t.Fatal(w.Body.String())
		}
		var titles []string
		for _, row := range page.Items {
			titles = append(titles, row.Title)
		}
		if strings.Join(titles, " ") != want {
			t.Errorf("%s: got %v, want %s", body, titles, want)
		}
	}
}
