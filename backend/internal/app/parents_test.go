package app

import (
	"context"
	"errors"
	"path/filepath"
	"testing"

	"github.com/s4na/kifu/internal/activity"
	"github.com/s4na/kifu/internal/item"
)

func TestArchivedParentCannotBeSelectedAgain(t *testing.T) {
	db, err := openTest(filepath.Join(t.TempDir(), "archived-parent.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	save := func(i item.Item) item.Item {
		t.Helper()
		saved, err := db.Items.Save(i)
		if err != nil {
			t.Fatal(err)
		}
		return saved
	}
	project := save(item.Item{Kind: "project", Title: "計画"})
	child := save(item.Item{Kind: "issue", Title: "作業", Parent: project.ID})
	if _, err := db.Items.Archive(item.Archive{ID: project.ID, Archived: true}); err != nil {
		t.Fatal(err)
	}
	draft := item.Item{Kind: "issue", Title: "新規", Parent: project.ID}
	if _, err := db.Items.Save(draft); err == nil {
		t.Fatal("created a child of an archived project")
	}
	child.Title = "修正"
	child = save(child)
	if child.Parent != project.ID {
		t.Fatal("lost existing parent", child)
	}
	// Only the direct parent must be selectable.
	save(item.Item{Kind: "issue", Title: "子作業", Parent: child.ID})
	stale := child
	child.Parent = 0
	child = save(child)
	if _, err := db.Items.Save(stale); !errors.Is(err, item.ErrConflict) {
		t.Fatal("stale edit", err)
	}
	child.Parent = project.ID
	if _, err := db.Items.Save(child); err == nil {
		t.Fatal("reassigned an archived project")
	}
	// Restoring the previous relationship through undo is still allowed.
	child.Parent = 0
	save(child)
	history, err := db.Activity.List(activity.ActivityFilter{ItemID: child.ID})
	if err != nil || len(history.Activities) == 0 || !history.Activities[0].CanUndo {
		t.Fatal(history, err)
	}
	if _, err := db.Items.Undo(item.UndoRequest{ID: history.Activities[0].ID}); err != nil {
		t.Fatal(err)
	}
	restored, err := db.Items.Get("issue", child.ID)
	if err != nil || restored.Parent != project.ID {
		t.Fatal(restored, err)
	}
	if _, err := db.Items.Archive(item.Archive{ID: project.ID, Archived: false}); err != nil {
		t.Fatal(err)
	}
	save(draft)
}

func TestParentSearch(t *testing.T) {
	db, err := openTest(filepath.Join(t.TempDir(), "parents.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	create := func(kind, title string, parent int64) int64 {
		t.Helper()
		saved, err := db.Items.Save(item.Item{Kind: kind, Title: title, Parent: parent})
		if err != nil {
			t.Fatal(err)
		}
		return saved.ID
	}
	initiative := create("initiative", "本棚の整理", 0)
	project := create("project", "本棚の更新", initiative)
	current := create("issue", "本棚のデザイン", project)
	child := create("issue", "本棚の幅", current)
	create("issue", "本棚の幅を計測", child)
	peer := create("issue", "本棚のUI 100%", project)
	if _, err := db.Items.Archive(item.Archive{ID: child, Archived: true}); err != nil {
		t.Fatal(err)
	}
	find := func(kind, query string, id int64) []item.ItemOption {
		t.Helper()
		rows, err := db.Items.Parents(t.Context(), item.ParentQuery{Kind: kind, ID: id, Query: query})
		if err != nil {
			t.Fatal(err)
		}
		return rows
	}
	if rows := find("issue", "本棚", current); len(rows) != 2 || rows[0].ID != project || rows[1].ID != peer {
		t.Fatal(rows)
	}
	if rows := find("project", "本", project); len(rows) != 1 || rows[0].ID != initiative {
		t.Fatal(rows)
	}
	if rows := find("issue", "ui 100%", 0); len(rows) != 1 || rows[0].ID != peer {
		t.Fatal(rows)
	}
	if rows := find("issue", "  ", 0); len(rows) != 0 {
		t.Fatal(rows)
	}
	if rows := find("issue", "#2", 0); len(rows) != 1 || rows[0].ID != project {
		t.Fatal(rows)
	}
	for range 20 {
		create("issue", "本棚の候補", project)
	}
	if rows := find("issue", "本", current); len(rows) != 12 {
		t.Fatal(rows)
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if _, err := db.Items.Parents(ctx, item.ParentQuery{Kind: "issue", Query: "本"}); !errors.Is(err, context.Canceled) {
		t.Fatal(err)
	}
}

func TestItemOptions(t *testing.T) {
	db, err := openTest(filepath.Join(t.TempDir(), "options.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	for _, kind := range []string{"initiative", "project", "issue", "issue", "view"} {
		i := item.Item{Title: "共通", Kind: kind}
		if kind == "view" {
			i.Mode = "gantt"
		}
		if _, err := db.Items.Save(i); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := db.Items.Archive(item.Archive{ID: 4, Archived: true}); err != nil {
		t.Fatal(err)
	}
	for scope, n := range map[string]int{"all": 3, "review": 2, "issue": 1, "initiative": 1, "project": 1} {
		rows, err := db.Items.Options(t.Context(), item.OptionQuery{Scope: scope, Query: "共通"})
		if err != nil || len(rows) != n {
			t.Fatal(scope, rows, err)
		}
		for _, row := range rows {
			if scope == "review" && row.Kind != "issue" || scope != "review" && row.ArchivedAt != "" || row.Kind == "view" {
				t.Fatal(row)
			}
		}
	}
	if _, err := db.Items.Options(t.Context(), item.OptionQuery{Scope: "unexpected", Query: "共通"}); err == nil {
		t.Fatal("invalid scope accepted")
	}
}
