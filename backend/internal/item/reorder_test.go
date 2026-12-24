package item_test

import (
	"errors"
	"fmt"
	"path/filepath"
	"slices"
	"testing"

	"github.com/s4na/kifu/internal/item"
)

func expectOrder(t *testing.T, s testItems, b item.Browse, want ...int64) {
	t.Helper()
	page, err := s.Browse(t.Context(), b)
	if err != nil {
		t.Fatal(err)
	}
	ids := page.ProjectIDs
	if b.Mode != "progress" {
		for _, row := range page.Items {
			ids = append(ids, row.ID)
		}
	}
	if !slices.Equal(ids, want) {
		t.Fatalf("%+v: got %v, want %v", b, ids, want)
	}
}

func TestIndependentOrders(t *testing.T) {
	path := filepath.Join(t.TempDir(), "order.db")
	s := openItems(t, path)
	for _, i := range []item.Item{
		{Kind: "initiative", Title: "I"},
		{Kind: "project", Title: "P", Parent: 1},
		{Kind: "project", Title: "Q", Parent: 1},
		{Kind: "issue", Title: "A", Parent: 2, Status: "todo"},
		{Kind: "issue", Title: "B", Parent: 2, Status: "done"},
		{Kind: "issue", Title: "C", Parent: 2, Status: "todo"},
		{Kind: "view", Title: "V", Mode: "list", Query: "under:2"},
		{Kind: "issue", Title: "D", Parent: 4},
		{Kind: "issue", Title: "E", Parent: 4},
	} {
		if _, err := s.Save(i); err != nil {
			t.Fatal(err)
		}
	}
	move := func(scope string, id, target int64, after bool) {
		t.Helper()
		if _, err := s.Reorder(item.Reorder{Scope: scope, ID: id, Target: target, After: after}); err != nil {
			t.Fatal(err)
		}
	}
	move("initiative:1", 3, 2, false)
	move("project:2", 6, 4, false)
	move("view:7", 4, 6, true)
	move("issues", 9, 8, false)
	fresh := openItems(t, path)
	expectOrder(t, fresh, item.Browse{Mode: "progress", Scope: "initiative:1", Query: "under:1"}, 3, 2)
	expectOrder(t, fresh, item.Browse{Mode: "navigation"}, 1, 2, 3, 7)
	expectOrder(t, fresh, item.Browse{Mode: "list", Scope: "project:2", Query: "under:2"}, 6, 4, 8, 9, 5)
	expectOrder(t, fresh, item.Browse{Mode: "list", Scope: "project:2", Query: "under:2 status:todo", Limit: 2}, 6, 4)
	expectOrder(t, fresh, item.Browse{Mode: "list", Scope: "view:7", Query: "under:2"}, 5, 6, 4, 8, 9)
	expectOrder(t, fresh, item.Browse{Mode: "list"}, 4, 9, 8, 5, 6)
	expectOrder(t, fresh, item.Browse{Mode: "list", Query: "status:open"}, 4, 9, 8, 6)
	expectOrder(t, fresh, item.Browse{Mode: "list", Sort: "id"}, 4, 8, 9, 5, 6)
	for _, bad := range []item.Reorder{
		{Scope: "initiative:1", ID: 4, Target: 3},
		{Scope: "project:02", ID: 4, Target: 6},
		{Scope: "view:2", ID: 6, Target: 4},
		{Scope: "issues", ID: 4, Target: 4},
		{Scope: "issues", ID: 99, Target: 4},
	} {
		if _, err := s.Reorder(bad); err == nil {
			t.Fatalf("accepted %+v", bad)
		}
	}
	if _, err := s.Archive(item.Archive{ID: 6, Archived: true}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Reorder(item.Reorder{Scope: "issues", ID: 6, Target: 4}); !errors.Is(err, item.ErrConflict) {
		t.Fatal(err)
	}
	var n int
	if err := s.repo.DB.QueryRow("SELECT count(*) FROM item_orders").Scan(&n); err != nil || n != 4 {
		t.Fatal(n, err)
	}
}

func TestConcurrentReorder(t *testing.T) {
	path := filepath.Join(t.TempDir(), "concurrent.db")
	a, b := openItems(t, path), openItems(t, path)
	for i := range 5 {
		if _, err := a.Save(item.Item{Kind: "issue", Title: fmt.Sprint(i)}); err != nil {
			t.Fatal(err)
		}
	}
	race := func(first, second int64) []error {
		start := make(chan struct{})
		errs := make(chan error, 2)
		for i, s := range []testItems{a, b} {
			id := []int64{first, second}[i]
			go func() {
				<-start
				_, err := s.Reorder(item.Reorder{Scope: "issues", ID: id, Target: 2})
				errs <- err
			}()
		}
		close(start)
		return []error{<-errs, <-errs}
	}
	for _, err := range race(4, 5) {
		if err != nil {
			t.Fatal(err)
		}
	}
	page, err := a.Browse(t.Context(), item.Browse{Mode: "list"})
	if err != nil || len(page.Items) != 5 {
		t.Fatal(err, page)
	}
	if page.Items[1].ID == 4 {
		expectOrder(t, a, item.Browse{Mode: "list"}, 1, 4, 5, 2, 3)
	} else {
		expectOrder(t, a, item.Browse{Mode: "list"}, 1, 5, 4, 2, 3)
	}
	errs := race(3, 3)
	if !(errs[0] == nil && errors.Is(errs[1], item.ErrConflict) || errs[1] == nil && errors.Is(errs[0], item.ErrConflict)) {
		t.Fatal(errs)
	}
}

func TestLongMovesChangeOneRow(t *testing.T) {
	s := openItems(t, filepath.Join(t.TempDir(), "large.db"))
	_, err := s.repo.DB.Exec(`WITH RECURSIVE nums(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM nums WHERE n<10000)
 INSERT INTO items(kind,title,parent_id,status,due,mode,query) SELECT 'issue',n,0,'todo','','','' FROM nums`)
	if err != nil {
		t.Fatal(err)
	}
	for _, m := range []item.Reorder{{Scope: "issues", ID: 1, Target: 10000, After: true}, {Scope: "issues", ID: 1, Target: 2}} {
		var before, after int
		if err := s.repo.DB.QueryRow("SELECT total_changes()").Scan(&before); err != nil {
			t.Fatal(err)
		}
		if _, err := s.Reorder(m); err != nil {
			t.Fatal(err)
		}
		if err := s.repo.DB.QueryRow("SELECT total_changes()").Scan(&after); err != nil || after-before != 1 {
			t.Fatal(before, after, err)
		}
		if m.After {
			expectOrder(t, s, item.Browse{Mode: "list", Offset: 9998, Limit: 2}, 10000, 1)
			if _, err := s.Save(item.Item{Kind: "issue", Title: "new"}); err != nil {
				t.Fatal(err)
			}
			expectOrder(t, s, item.Browse{Mode: "list", Offset: 9999}, 1, 10001)
		}
	}
	expectOrder(t, s, item.Browse{Mode: "list", Limit: 2}, 1, 2)
}

func TestIssuesWithoutProject(t *testing.T) {
	s := openItems(t, filepath.Join(t.TempDir(), "unassigned.db"))
	for _, row := range []item.Item{
		{Kind: "project", Title: "P"},
		{Kind: "issue", Title: "A", Parent: 1},
		{Kind: "issue", Title: "B", Parent: 2, Status: "todo"},
		{Kind: "issue", Title: "C", Status: "done"},
		{Kind: "issue", Title: "D", Parent: 4, Status: "todo"},
		{Kind: "issue", Title: "E", Parent: 5, Status: "todo"},
	} {
		if _, err := s.Save(row); err != nil {
			t.Fatal(err)
		}
	}
	expectOrder(t, s, item.Browse{Mode: "list", Query: "project:none"}, 4, 5, 6)
	expectOrder(t, s, item.Browse{Mode: "list", Query: "project:none status:todo", Limit: 1, Offset: 1}, 6)
	expectOrder(t, s, item.Browse{Mode: "kanban", Query: "project:none", Status: "todo"}, 5, 6)
}

func TestUpdatedAtAndSavedOrder(t *testing.T) {
	path := filepath.Join(t.TempDir(), "updated.db")
	s := openItems(t, path)
	for _, kind := range []string{"initiative", "project", "issue", "issue", "issue"} {
		row, err := s.Save(item.Item{Kind: kind, Title: "作成", UpdatedAt: "invalid"})
		if err != nil || row.UpdatedAt == "" || row.UpdatedAt == "invalid" {
			t.Fatal(row, err)
		}
	}
	if _, err := s.Reorder(item.Reorder{Scope: "issues", ID: 5, Target: 3}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.repo.DB.Exec("UPDATE items SET updated_at='2020-01-01T00:00:00Z' WHERE id=4"); err != nil {
		t.Fatal(err)
	}
	expectOrder(t, s, item.Browse{Mode: "list", Sort: "updated_at"}, 4, 3, 5)
	title := "編集"
	if _, err := s.Update(item.ItemUpdate{ID: 4, Version: 1, Title: &title}); err != nil {
		t.Fatal(err)
	}
	fresh := openItems(t, path)
	expectOrder(t, fresh, item.Browse{Mode: "list", Sort: "updated_at", Desc: true, Limit: 2}, 4, 5)
	expectOrder(t, fresh, item.Browse{Mode: "list", Sort: "order", Desc: true}, 4, 3, 5)
	expectOrder(t, fresh, item.Browse{Mode: "list"}, 5, 3, 4)
}

func TestBoardColumnsAreIndependentByKind(t *testing.T) {
	s := openItems(t, filepath.Join(t.TempDir(), "boards.db"))
	s.repo.DB = s.repo.DB.WithSource("web")
	for _, kind := range []string{"initiative", "project", "project", "issue", "view"} {
		row := item.Item{Kind: kind, Title: kind}
		if kind == "view" {
			row.Mode = "kanban"
		}
		if _, err := s.Save(row); err != nil {
			t.Fatal(err)
		}
	}
	move := func(id, before int64, status string) error {
		_, err := s.Move(item.Move{ID: id, Version: 1, Status: status, Before: before})
		return err
	}
	if move(1, 2, "backlog") == nil || move(2, 4, "backlog") == nil || move(5, 0, "todo") == nil {
		t.Fatal("accepted a card from another board or a saved view")
	}
	if err := move(3, 2, "backlog"); err != nil {
		t.Fatal(err)
	}
	if err := move(1, 0, "done"); err != nil {
		t.Fatal(err)
	}
	if err := move(1, 0, "todo"); !errors.Is(err, item.ErrConflict) {
		t.Fatalf("stale move: %v", err)
	}
	rows, err := s.List(item.Filter{})
	if err != nil {
		t.Fatal(err)
	}
	for _, row := range rows {
		if row.BoardOrder != map[int64]int{1: 1, 2: 2, 3: 1}[row.ID] || (row.ID == 1 && row.Status != "done") {
			t.Fatalf("unexpected card: %+v", row)
		}
	}
	var activityID int64
	if err := s.repo.DB.QueryRow("SELECT activity_id FROM item_undo WHERE item_id=3").Scan(&activityID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Undo(item.UndoRequest{ID: activityID}); err != nil {
		t.Fatal(err)
	}
	for id, want := range map[int64]int{2: 1, 3: 2} {
		row, err := s.Get("project", id)
		if err != nil || row.BoardOrder != want {
			t.Fatalf("undo project %d: got position %d, want %d, error %v", id, row.BoardOrder, want, err)
		}
	}
}
