package app

import (
	"errors"
	"path/filepath"
	"slices"
	"testing"
	"time"

	"github.com/s4na/kifu/internal/issue"
	"github.com/s4na/kifu/internal/item"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

func TestTreeAndArchive(t *testing.T) {
	path := filepath.Join(t.TempDir(), "kifu.sqlite3")
	a, err := openTest(path)
	if err != nil {
		t.Fatal(err)
	}
	defer a.Close()
	b, err := openTest(path)
	if err != nil {
		t.Fatal(err)
	}
	defer b.Close()
	save := func(record item.Item) item.Item {
		i, err := a.Items.Save(record)
		if err != nil {
			t.Fatal(err)
		}
		return i
	}
	goal := save(item.Item{Kind: "initiative", Title: "施策"})
	project := save(item.Item{Kind: "project", Title: "計画", Parent: goal.ID})
	parent := save(item.Item{Kind: "issue", Title: "親", Parent: project.ID})
	child := save(item.Item{Kind: "issue", Title: "子", Status: "waiting", Parent: parent.ID})
	parent.Parent = child.ID
	if _, err := a.Items.Save(parent); err == nil {
		t.Fatal("cycle accepted")
	}
	view := save(item.Item{Kind: "view", Title: "待ち", Mode: "list", Query: "under:1 status:waiting"})
	check := func(q string, n int) {
		rows, err := b.Items.List(item.Filter{Query: q})
		if err != nil || len(rows) != n || n == 1 && (rows[0].ID != child.ID || rows[0].Status != "waiting") {
			t.Fatal(rows, err)
		}
	}
	check(view.Query, 1)
	if _, err := a.Items.Archive(item.Archive{ID: child.ID, Archived: true}); err != nil {
		t.Fatal(err)
	}
	check(view.Query, 0)
	check("archived:true", 1)
	if _, err := a.Items.Archive(item.Archive{ID: child.ID, Archived: false}); err != nil {
		t.Fatal(err)
	}
	check(view.Query, 1)
}

func TestTags(t *testing.T) {
	s, err := openTest(filepath.Join(t.TempDir(), "tags.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	i, err := s.Items.Save(item.Item{Kind: "issue", Title: "検索", Tags: []string{"UI", "検索", "UI"}})
	if err != nil || len(i.Tags) != 2 {
		t.Fatal(i, err)
	}
	rows, err := s.Items.List(item.Filter{Query: "tag:検索 tag:UI"})
	if err != nil || len(rows) != 1 {
		t.Fatal(rows, err)
	}
	i.Tags = nil
	if _, err := s.Items.Save(i); err != nil {
		t.Fatal(err)
	}
	if rows, err := s.Items.List(item.Filter{Query: "tag:UI"}); err != nil || len(rows) != 0 {
		t.Fatal(rows, err)
	}
}

func TestIssueTimestamps(t *testing.T) {
	path := filepath.Join(t.TempDir(), "timestamps.db")
	s, err := openTest(path)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	save := func(i item.Item) item.Item {
		t.Helper()
		saved, err := s.Items.Save(i)
		if err != nil {
			t.Fatal(err)
		}
		return saved
	}
	i := save(item.Item{Kind: "issue", Title: "作業", CreatedAt: "fake", CompletedAt: "fake"})
	created := i.CreatedAt
	if _, err := time.Parse(time.RFC3339Nano, created); err != nil || i.CompletedAt != "" {
		t.Fatal(i, err)
	}
	i.Status = "done"
	i.CreatedAt = "fake"
	i = save(i)
	completed := i.CompletedAt
	if _, err := time.Parse(time.RFC3339Nano, completed); err != nil || i.CreatedAt != created {
		t.Fatal(i, err)
	}
	i.Title = "変更"
	i.CompletedAt = "fake"
	i = save(i)
	if i.CompletedAt != completed {
		t.Fatal(i)
	}
	if _, err := s.Items.Archive(item.Archive{ID: i.ID, Archived: true}); err != nil {
		t.Fatal(err)
	}
	rows, err := s.Items.List(item.Filter{ID: i.ID, Query: "archived:true"})
	if err != nil || len(rows) != 1 || rows[0].CreatedAt != created || rows[0].CompletedAt != completed {
		t.Fatal(rows, err)
	}
	i.Status = "waiting"
	i = save(i)
	if i.CompletedAt != "" {
		t.Fatal(i)
	}
	i.Status = "done"
	i = save(i)
	if i.CompletedAt == "" || i.CreatedAt != created {
		t.Fatal(i)
	}
	done := save(item.Item{Kind: "issue", Title: "完了済み", Status: "done"})
	if done.CreatedAt == "" || done.CreatedAt != done.CompletedAt {
		t.Fatal(done)
	}
}

type testDB struct {
	sqlite.DB
	Services
}

//declscope:shared // Integration suites use the same database setup.
func openTest(path string) (testDB, error) {
	db, err := sqlite.Open(path)
	if err != nil {
		return testDB{}, err
	}
	return testDB{db, New(db)}, nil
}

func TestConcurrentEdits(t *testing.T) {
	path := filepath.Join(t.TempDir(), "edits.db")
	web, err := openTest(path)
	if err != nil {
		t.Fatal(err)
	}
	defer web.Close()
	mcp, err := openTest(path)
	if err != nil {
		t.Fatal(err)
	}
	defer mcp.Close()

	draft, err := web.Items.Save(item.Item{Kind: "issue", Title: "初稿", Status: "todo", Tags: []string{"旧"}})
	if err != nil || draft.Version != 1 {
		t.Fatal(draft, err)
	}
	other := draft
	other.Status, other.Tags = "done", []string{"新"}
	saved, err := mcp.Items.Save(other)
	if err != nil || saved.Version != 2 || saved.CompletedAt == "" {
		t.Fatal(saved, err)
	}
	draft.Title = "修正"
	if _, err = web.Items.Save(draft); !errors.Is(err, item.ErrConflict) {
		t.Fatal("stale edit", err)
	}
	rows, err := web.Items.List(item.Filter{ID: draft.ID})
	if err != nil || len(rows) != 1 {
		t.Fatal(rows, err)
	}
	current := rows[0]
	if current.Title != saved.Title || current.Status != "done" || current.CompletedAt != saved.CompletedAt || current.Version != saved.Version || !slices.Equal(current.Tags, saved.Tags) {
		t.Fatalf("conflict changed item: %+v", current)
	}
	current.Title = draft.Title
	if updated, err := web.Items.Save(current); err != nil || updated.Version != 3 || updated.CompletedAt != saved.CompletedAt {
		t.Fatal(updated, err)
	}
}

func TestDataVersion(t *testing.T) {
	path := filepath.Join(t.TempDir(), "live.db")
	a, err := openTest(path)
	if err != nil {
		t.Fatal(err)
	}
	defer a.Close()
	b, err := openTest(path)
	if err != nil {
		t.Fatal(err)
	}
	defer b.Close()
	version := func() string {
		v := a.DataVersion(t.Context())
		if v == "" {
			t.Fatal("no version")
		}
		return v
	}
	previous := version()
	if version() != previous {
		t.Fatal("changed on read")
	}
	for _, writer := range []testDB{a, b} {
		if _, err := writer.Items.Save(item.Item{Kind: "issue", Title: "確認"}); err != nil {
			t.Fatal(err)
		}
		if version() == previous {
			t.Fatal("missed write")
		}
		previous = version()
	}
	a.SetMaxIdleConns(0)
	previous = version()
	if version() == previous {
		t.Fatal("reused version across connections")
	}
}

func TestExtractTodos(t *testing.T) {
	a, err := openTest(filepath.Join(t.TempDir(), "kifu.sqlite3"))
	if err != nil {
		t.Fatal(err)
	}
	defer a.Close()
	todos := []issue.Todo{{Title: "同名", Done: true}, {Title: "同名"}, {Title: "確認"}}
	parent, err := a.Items.Save(item.Item{Kind: "issue", Title: "親", Todos: todos})
	if err != nil {
		t.Fatal(err)
	}
	req := item.TodoExtraction{Parent: parent, Indexes: []int{2, 0}}
	// The child fails validation after the parent update. Both changes must roll back.
	if _, err := a.Items.ExtractTodos(req); err == nil {
		t.Fatal("empty title accepted")
	}
	original, err := a.Items.Get("issue", parent.ID)
	if err != nil || original.Version != parent.Version || !slices.Equal(original.Todos, todos) {
		t.Fatal(original, err)
	}
	req.Title = "子"
	saved, err := a.Items.ExtractTodos(req)
	if err != nil || !slices.Equal(saved.Todos, todos[1:2]) {
		t.Fatal(saved, err)
	}
	if _, err := a.Items.ExtractTodos(req); !errors.Is(err, item.ErrConflict) {
		t.Fatal("stale extraction", err)
	}
	rows, err := a.Items.List(item.Filter{Kind: "issue"})
	if err != nil || len(rows) != 2 {
		t.Fatal(rows, err)
	}
	for _, row := range rows {
		if row.ID != parent.ID && (row.Parent != parent.ID || row.Title != "子" || !slices.Equal(row.Todos, []issue.Todo{todos[0], todos[2]})) {
			t.Fatal(row)
		}
	}
}
