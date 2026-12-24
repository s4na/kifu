package item_test

import (
	"path/filepath"
	"testing"

	"github.com/s4na/kifu/internal/item"
)

func TestDirectoryProgress(t *testing.T) {
	s := openItems(t, filepath.Join(t.TempDir(), "progress.db"))
	for _, row := range []item.Item{
		{Kind: "initiative", Title: "Goal"},
		{Kind: "project", Title: "First", Parent: 1},
		{Kind: "project", Title: "Second", Parent: 1},
		{Kind: "issue", Title: "Parent", Parent: 2, Status: "done"},
		{Kind: "issue", Title: "Child", Parent: 4, Status: "done"},
		{Kind: "issue", Title: "Open", Parent: 3, Status: "todo"},
		{Kind: "issue", Title: "Another", Parent: 3, Status: "done"},
		{Kind: "issue", Title: "Unassigned", Status: "done"},
	} {
		if _, err := s.Save(row); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := s.Archive(item.Archive{ID: 4, Archived: true}); err != nil {
		t.Fatal(err)
	}
	page, err := s.Browse(t.Context(), item.Browse{Mode: "directory"})
	if err != nil {
		t.Fatal(err)
	}
	want := map[int64]item.IssueProgress{1: {ID: 1, Total: 3, Done: 2}, 2: {ID: 2, Total: 1, Done: 1}, 3: {ID: 3, Total: 2, Done: 1}}
	for _, row := range page.Progress {
		if row != want[row.ID] {
			t.Fatalf("unexpected counts: %+v", row)
		}
		delete(want, row.ID)
	}
	if len(want) > 0 {
		t.Fatalf("missing counts: %+v", want)
	}
}
