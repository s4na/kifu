package item_test

import (
	"path/filepath"
	"testing"

	"github.com/s4na/kifu/internal/item"
)

func TestKanbanProjectOutsideFilter(t *testing.T) {
	s := openItems(t, filepath.Join(t.TempDir(), "board.db"))
	for _, row := range []item.Item{
		{Kind: "project", Title: "Release"},
		{Kind: "issue", Title: "Parent", Parent: 1, Status: "done"},
		{Kind: "issue", Title: "Check nested", Parent: 2, Status: "todo"},
		{Kind: "issue", Title: "Check direct", Parent: 1, Status: "todo"},
		{Kind: "issue", Title: "Check root", Status: "todo"},
	} {
		if _, err := s.Save(row); err != nil {
			t.Fatal(err)
		}
	}
	for offset, want := range []string{"Release", "Release", ""} {
		page, err := s.Browse(t.Context(), item.Browse{Mode: "kanban", Status: "todo", Query: "Check", Limit: 1, Offset: offset})
		if err != nil {
			t.Fatal(err)
		}
		if len(page.Items) != 1 || page.Items[0].ProjectTitle != want || page.Items[0].Body != "" {
			t.Fatalf("offset %d: %+v", offset, page)
		}
	}
}
