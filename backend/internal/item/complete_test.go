package item_test

import (
	"errors"
	"path/filepath"
	"strings"
	"testing"

	"github.com/s4na/kifu/internal/item"
	itemstore "github.com/s4na/kifu/internal/item/store"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

//declscope:shared // Item tests share the database fixture type.
type testItems struct {
	item.Service
	repo *itemstore.Repository
}

//declscope:shared // Item tests need the same initialized store.
func openItems(t *testing.T, path string) testItems {
	t.Helper()
	db, err := sqlite.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	repo := &itemstore.Repository{DB: db}
	return testItems{Service: item.New(repo.Ports()), repo: repo}
}

func dailyIssue(t *testing.T, s testItems) item.Item {
	t.Helper()
	i, err := s.Save(item.Item{Kind: "issue", Title: "日報", Status: "todo", Due: "2028-02-28", Recurrence: "daily"})
	if err != nil {
		t.Fatal(err)
	}
	return i
}

func TestRecurringCompletionRollsBack(t *testing.T) {
	for _, action := range []string{"save", "move"} {
		t.Run(action, func(t *testing.T) {
			s := openItems(t, filepath.Join(t.TempDir(), "rollback.db"))
			first := dailyIssue(t, s)
			// Fail after both the original and its successor have been written.
			_, err := s.repo.DB.Exec(`CREATE TRIGGER reject_occurrence BEFORE INSERT ON issue_occurrences
 BEGIN SELECT RAISE(ABORT,'reject occurrence'); END`)
			if err != nil {
				t.Fatal(err)
			}
			if action == "save" {
				done := first
				done.Status = "done"
				_, err = s.Save(done)
			} else {
				_, err = s.Move(item.Move{ID: first.ID, Version: first.Version, Status: "done"})
			}
			if err == nil || !strings.Contains(err.Error(), "reject occurrence") {
				t.Fatalf("expected occurrence failure, got %v", err)
			}
			rows, err := s.List(item.Filter{Kind: "issue", Query: "archived:all"})
			if err != nil || len(rows) != 1 || rows[0].ID != first.ID || rows[0].Status != "todo" || rows[0].CompletedAt != "" || rows[0].Version != first.Version {
				t.Fatalf("completion was not rolled back: %+v, %v", rows, err)
			}
		})
	}
}

func TestConcurrentRecurringCompletion(t *testing.T) {
	path := filepath.Join(t.TempDir(), "concurrent.db")
	editor, board := openItems(t, path), openItems(t, path)
	first := dailyIssue(t, editor)
	start := make(chan struct{})
	results := make(chan error, 2)
	go func() {
		done := first
		done.Status = "done"
		<-start
		_, err := editor.Save(done)
		results <- err
	}()
	go func() {
		<-start
		_, err := board.Move(item.Move{ID: first.ID, Version: first.Version, Status: "done"})
		results <- err
	}()
	close(start)
	a, b := <-results, <-results
	if a != nil {
		a, b = b, a
	}
	if a != nil || !errors.Is(b, item.ErrConflict) {
		t.Fatalf("expected one success and one conflict, got %v and %v", a, b)
	}
	current, err := editor.Get("issue", first.ID)
	if err != nil || current.Status != "done" || current.Version != first.Version+1 {
		t.Fatal(current, err)
	}
	pending, err := editor.List(item.Filter{Kind: "issue", Query: "status:todo"})
	if err != nil || len(pending) != 1 || pending[0].ID == first.ID || pending[0].Due != "2028-02-29" {
		t.Fatal(pending, err)
	}
}
