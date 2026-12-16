package app

import (
	"errors"
	"path/filepath"
	"testing"

	"github.com/s4na/kifu/internal/issue"
	"github.com/s4na/kifu/internal/item"
)

func TestTodoAndBoardMove(t *testing.T) {
	path := filepath.Join(t.TempDir(), "board.db")
	s, err := openTest(path)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	record := item.Item{Kind: "issue", Status: "todo", Title: "作業", Body: "一行目\n二行目", Todos: []issue.Todo{{Title: "確認"}}}
	a, err := s.Items.Save(record)
	if err != nil {
		t.Fatal(err)
	}
	b, err := s.Items.Save(record)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.Items.CheckTodo(item.TodoCheck{ID: a.ID, Version: a.Version, Title: "古い項目", Done: true}); err == nil {
		t.Fatal("stale check accepted")
	}
	checked, err := s.Items.CheckTodo(item.TodoCheck{ID: a.ID, Version: a.Version, Title: "確認", Done: true})
	if err != nil || checked.Version != a.Version+1 {
		t.Fatal(checked, err)
	}
	if _, err := s.Items.Save(a); !errors.Is(err, item.ErrConflict) {
		t.Fatal("stale edit after check", err)
	}
	if _, err := s.Items.CheckTodo(item.TodoCheck{ID: a.ID, Version: a.Version, Title: "確認", Done: false}); !errors.Is(err, item.ErrConflict) {
		t.Fatal("stale check", err)
	}
	moved, err := s.Items.Move(item.Move{ID: b.ID, Version: b.Version, Status: "todo", Before: a.ID})
	if err != nil || moved.Version != b.Version+1 {
		t.Fatal(moved, err)
	}
	if _, err := s.Items.Move(item.Move{ID: b.ID, Version: b.Version, Status: "done"}); !errors.Is(err, item.ErrConflict) {
		t.Fatal("stale move", err)
	}
	rows, err := s.Items.List(item.Filter{})
	if err != nil || len(rows) != 2 || rows[0].BoardOrder <= rows[1].BoardOrder || !rows[0].Todos[0].Done || rows[0].Status != "todo" {
		t.Fatal(rows, err)
	}
	if _, err := s.Items.Move(item.Move{ID: a.ID, Version: checked.Version, Status: "done"}); err != nil {
		t.Fatal(err)
	}
	rows, err = s.Items.List(item.Filter{ID: a.ID})
	if err != nil || len(rows) != 1 || rows[0].CompletedAt == "" || rows[0].Status != "done" || rows[0].Body != record.Body || !rows[0].Todos[0].Done {
		t.Fatal(rows, err)
	}
	if _, err := s.Items.Move(item.Move{ID: a.ID, Version: rows[0].Version, Status: "todo"}); err != nil {
		t.Fatal(err)
	}
	rows, err = s.Items.List(item.Filter{ID: a.ID})
	if err != nil || len(rows) != 1 || rows[0].CompletedAt != "" {
		t.Fatal(rows, err)
	}
}
