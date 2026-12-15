package main

import (
	"path/filepath"
	"testing"
	"time"
)

func TestTreeAndArchive(t *testing.T) {
	path := filepath.Join(t.TempDir(), "kifu.sqlite3")
	a, err := openStore(path)
	if err != nil {
		t.Fatal(err)
	}
	defer a.Close()
	b, err := openStore(path)
	if err != nil {
		t.Fatal(err)
	}
	defer b.Close()
	save := func(item Item) Item {
		i, err := a.save(item)
		if err != nil {
			t.Fatal(err)
		}
		return i
	}
	goal := save(Item{Kind: "initiative", Title: "施策"})
	project := save(Item{Kind: "project", Title: "計画", Parent: goal.ID})
	parent := save(Item{Kind: "issue", Title: "親", Parent: project.ID})
	child := save(Item{Kind: "issue", Title: "子", Status: "waiting", Parent: parent.ID})
	parent.Parent = child.ID
	if _, err := a.save(parent); err == nil {
		t.Fatal("cycle accepted")
	}
	view := save(Item{Kind: "view", Title: "待ち", Mode: "list", Query: "under:1 status:waiting"})
	check := func(q string, n int) {
		rows, err := b.list(Filter{Query: q})
		if err != nil || len(rows) != n || n == 1 && (rows[0].ID != child.ID || rows[0].Status != "waiting") {
			t.Fatal(rows, err)
		}
	}
	check(view.Query, 1)
	if _, err := a.archive(Archive{child.ID, true}); err != nil {
		t.Fatal(err)
	}
	check(view.Query, 0)
	check("archived:true", 1)
	if _, err := a.archive(Archive{child.ID, false}); err != nil {
		t.Fatal(err)
	}
	check(view.Query, 1)
}

func TestTags(t *testing.T) {
	s, err := openStore(filepath.Join(t.TempDir(), "tags.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	i, err := s.save(Item{Kind: "issue", Title: "検索", Tags: []string{"UI", "検索", "UI"}})
	if err != nil || len(i.Tags) != 2 {
		t.Fatal(i, err)
	}
	rows, err := s.list(Filter{Query: "tag:検索 tag:UI"})
	if err != nil || len(rows) != 1 {
		t.Fatal(rows, err)
	}
	i.Tags = nil
	if _, err := s.save(i); err != nil {
		t.Fatal(err)
	}
	if rows, err := s.list(Filter{Query: "tag:UI"}); err != nil || len(rows) != 0 {
		t.Fatal(rows, err)
	}
}

func TestIssueTimestamps(t *testing.T) {
	path := filepath.Join(t.TempDir(), "timestamps.db")
	s, err := openStore(path)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	save := func(i Item) Item {
		t.Helper()
		saved, err := s.save(i)
		if err != nil {
			t.Fatal(err)
		}
		return saved
	}
	i := save(Item{Kind: "issue", Title: "作業", CreatedAt: "fake", CompletedAt: "fake"})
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
	if _, err := s.archive(Archive{i.ID, true}); err != nil {
		t.Fatal(err)
	}
	rows, err := s.list(Filter{ID: i.ID, Query: "archived:true"})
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
	done := save(Item{Kind: "issue", Title: "完了済み", Status: "done"})
	if done.CreatedAt == "" || done.CreatedAt != done.CompletedAt {
		t.Fatal(done)
	}
}
