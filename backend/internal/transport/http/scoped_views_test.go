package http

import (
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/s4na/kifu/internal/app"
	"github.com/s4na/kifu/internal/domain/account"
	"github.com/s4na/kifu/internal/domain/view"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

func TestPrivateViewPages(t *testing.T) {
	db, err := sqlite.Open(filepath.Join(t.TempDir(), "pages.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	s := app.New(db)
	if err := s.Configure("test", []byte("directory:\n  users: [{id: a, nickname: 青}, {id: b, nickname: 緑}]")); err != nil {
		t.Fatal(err)
	}
	owner, err := s.ForMember("a")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := owner.ScopedViews.SaveScopedView(view.ScopedView{Title: "手元の案件", Mode: "kanban", Query: "assignee:me"}); err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	pageRoutes(mux, fstest.MapFS{"index.html": {Data: []byte(`<div id="app"></div>`)}}, s)
	for _, tc := range []struct {
		user, path string
		code       int
		visible    bool
	}{
		{"a", "/views/s1", 200, true},
		{"b", "/issues", 200, false},
		{"b", "/views/s1", 404, false},
		{"b", "/search?from=/views/s1", 200, false},
	} {
		req := withUser(httptest.NewRequest(http.MethodGet, tc.path, nil), account.User{ID: tc.user})
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, req)
		if w.Code != tc.code || strings.Contains(w.Body.String(), "手元の案件") != tc.visible {
			t.Fatalf("%s %s: %d %s", tc.user, tc.path, w.Code, w.Body.String())
		}
	}
}
