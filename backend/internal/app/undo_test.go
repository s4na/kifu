package app

import (
	"errors"
	"path/filepath"
	"testing"

	"github.com/s4na/kifu/internal/activity"
	"github.com/s4na/kifu/internal/issue"
	"github.com/s4na/kifu/internal/item"
)

func TestUndoLatest(t *testing.T) {
	db, err := openTest(filepath.Join(t.TempDir(), "undo.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	first, err := db.Items.Save(item.Item{Title: "元", Kind: "issue", Status: "done", Tags: []string{"元"}, Body: "本文", Todos: []issue.Todo{{Title: "確認"}}})
	if err != nil {
		t.Fatal(err)
	}
	latest := func() int64 {
		rows, err := db.Activity.List(activity.ActivityFilter{ItemID: first.ID})
		if err != nil || len(rows.Activities) == 0 || !rows.Activities[0].CanUndo {
			t.Fatal(rows, err)
		}
		return rows.Activities[0].ID
	}
	create := latest()
	edit := first
	edit.Title = "修正"
	edit.Body = ""
	edit.Status = "todo"
	edit.Tags = nil
	edit.Todos = nil
	mcp := New(db.WithSource("mcp"))
	if _, err := mcp.Items.Save(edit); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Items.Undo(item.UndoRequest{ID: create}); err == nil {
		t.Fatal("stale undo")
	}
	id := latest()
	if _, err := db.Items.Undo(item.UndoRequest{ID: id}); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Items.Undo(item.UndoRequest{ID: id}); err == nil {
		t.Fatal("duplicate undo")
	}
	got, err := db.Items.Get("issue", first.ID)
	if err != nil || got.Version != 3 || got.Body != first.Body || got.Title != first.Title || got.CompletedAt != first.CompletedAt || len(got.Tags) != 1 || len(got.Todos) != 1 {
		t.Fatal(got, err)
	}
	check, err := db.Items.CheckTodo(item.TodoCheck{ID: got.ID, Version: got.Version, Title: "確認", Done: true})
	if err != nil {
		t.Fatal(err)
	}
	checked := latest()
	if _, err := db.Items.CheckTodo(check); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Items.CheckTodo(check); !errors.Is(err, item.ErrConflict) {
		t.Fatal("stale check", err)
	}
	got, err = db.Items.Get("issue", first.ID)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.Items.Save(got); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Items.Save(got); !errors.Is(err, item.ErrConflict) {
		t.Fatal("stale save", err)
	}
	if latest() != checked {
		t.Fatal("saving unchanged fields replaced the last change")
	}
	if _, err := db.Items.Undo(item.UndoRequest{ID: checked}); err != nil {
		t.Fatal(err)
	}
	got, err = db.Items.Get("issue", first.ID)
	if err != nil || got.Todos[0].Done {
		t.Fatal(got, err)
	}
}
