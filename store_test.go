package main

import (
	"path/filepath"
	"testing"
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
