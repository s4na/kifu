package sqlite

import (
	"errors"
	"path/filepath"
	"slices"
	"testing"

	"github.com/s4na/kifu/internal/domain/directory"
	"github.com/s4na/kifu/internal/domain/issue"
	"github.com/s4na/kifu/internal/domain/item"
	"github.com/s4na/kifu/internal/domain/view"
)

func TestScopedViewMembershipAndVersion(t *testing.T) {
	db, err := Open(filepath.Join(t.TempDir(), "views.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	roster := directory.Directory{Teams: []directory.Group{
		{ID: "design", Members: []string{"a", "b"}},
		{ID: "dev", Members: []string{"a", "c"}},
	}}
	service := func(id string) view.ScopedService { return view.ScopedService{Repo: db.WithDirectory(id, roster)} }
	a, b, c := service("a"), service("b"), service("c")
	save := func(s view.ScopedService, v view.ScopedView) view.ScopedView {
		t.Helper()
		out, err := s.SaveScopedView(v)
		if err != nil {
			t.Fatal(err)
		}
		return out
	}
	private := save(a, view.ScopedView{Title: "手元の作業", Mode: "list", Query: "assignee:me"})
	shared := save(a, view.ScopedView{Title: "対応中", Mode: "kanban", TeamID: "design", Query: "status:in_progress"})
	second := save(a, view.ScopedView{Title: "次の作業", Mode: "gantt"})
	check := func(s view.ScopedService, want ...view.ScopedView) {
		t.Helper()
		rows, err := s.ListScopedViews(view.ScopedFilter{})
		if err != nil || !slices.Equal(rows, want) {
			t.Fatalf("got %v, %v; want %v", rows, err, want)
		}
	}
	check(a, private, shared, second)
	check(b, shared)
	check(c)
	if rows, err := db.ListItems(item.Search{Kind: "view", Query: view.Parse("archived:all")}); err != nil || len(rows) != 0 {
		t.Fatal("shared items exposed scoped views", rows, err)
	}
	deny := func(s view.ScopedService, v view.ScopedView) {
		t.Helper()
		if _, err := s.SaveScopedView(v); err == nil {
			t.Fatalf("unexpected save: %+v", v)
		}
		if _, err := s.DeleteScopedView(view.ScopedVersion{ID: v.ID, Version: v.Version, TeamID: v.TeamID}); err == nil {
			t.Fatalf("unexpected delete: %+v", v)
		}
	}
	deny(service(""), private)
	deny(b, private)
	deny(c, shared)
	moved := shared
	moved.TeamID = "dev"
	deny(a, moved)
	if _, err := c.SaveScopedView(view.ScopedView{Title: "他チーム", Mode: "list", TeamID: "design"}); err == nil {
		t.Fatal("accepted nonmember")
	}
	changed := shared
	changed.Title = "今日の作業"
	changed = save(b, changed)
	if _, err := a.SaveScopedView(shared); !errors.Is(err, item.ErrConflict) {
		t.Fatal("stale view", err)
	}
	deny(a, shared)
	check(a, private, changed, second)
	if _, err := b.DeleteScopedView(view.ScopedVersion{ID: changed.ID, Version: changed.Version, TeamID: changed.TeamID}); err != nil {
		t.Fatal(err)
	}
	check(a, private, second)
	check(b)
}

func TestScopedViewFilters(t *testing.T) {
	db, err := Open(filepath.Join(t.TempDir(), "filters.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	d := directory.Directory{
		Teams:  []directory.Group{{ID: "sales", Members: []string{"ext:1", "ext:2"}}},
		Groups: []directory.Group{{ID: "temp:launch", Members: []string{"ext:2"}}},
	}
	s := item.Service{Repo: db.WithDirectory("ext:1", d), Users: []string{"ext:1", "ext:2"}}
	for _, row := range []item.Item{
		{Kind: "issue", Title: "電話", Priority: "high", Assignments: []issue.Assignment{{User: "ext:1"}}},
		{Kind: "issue", Title: "メール", Priority: "low", Assignments: []issue.Assignment{{User: "ext:2"}}},
		{Kind: "issue", Title: "未割り当て"},
		{Kind: "project", Title: "計画"},
	} {
		if _, err := s.Save(row); err != nil {
			t.Fatal(err)
		}
	}
	for query, want := range map[string][]int64{
		"assignee:me priority:high": {1},
		"assignee:ext:2":            {2},
		"memberof:sales":            {1, 2},
		"memberof:temp:launch":      {2},
		"memberof:unknown":          {},
		"priority:":                 {3},
		"priority:low assignee:me":  {},
	} {
		ids, err := s.IssueIDs(query)
		if err != nil || !slices.Equal(ids, want) {
			t.Errorf("%s: got %v, %v want %v", query, ids, err, want)
		}
		rows, err := s.List(item.Filter{Query: query})
		if err != nil || len(rows) != len(want) {
			t.Errorf("%s: got %v %v", query, rows, err)
		}
		page, err := s.Browse(t.Context(), item.Browse{Mode: "list", Query: query})
		if err != nil || len(page.Items) != len(want) {
			t.Errorf("%s: got %v %v", query, page, err)
		}
	}
	anonymous := item.Service{Repo: db}
	if rows, err := anonymous.IssueIDs("assignee:me"); err != nil || len(rows) != 0 {
		t.Fatal(rows, err)
	}
}
