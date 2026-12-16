package sqlite

import (
	"path/filepath"
	"testing"

	"github.com/s4na/kifu/internal/domain/item"
)

func TestQueryWithArchivedAncestor(t *testing.T) {
	s, err := openTest(filepath.Join(t.TempDir(), "search.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	for _, i := range []item.Item{
		{Kind: "initiative", Title: "Goal"},
		{Kind: "project", Title: "Project", Parent: 1},
		{Kind: "issue", Title: "Résumé:調査", Parent: 2, Tags: []string{"a", "b"}, Due: "2026-01-01"},
		{Kind: "issue", Title: "Other"},
	} {
		if _, err := s.Items.Save(i); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := s.Items.Archive(item.Archive{ID: 2, Archived: true}); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		query string
		count int
	}{
		{"under:1 under:2 tag:a tag:b status:backlog due:2026-01-01 RÉSUMÉ:調査", 1},
		{"under:1 status:done", 0}, {"under:1 tag:z", 0}, {"under:0", 0}, {"under:bad", 0},
		{"archived:", 0}, {"archived:all", 2}, {"archived:true", 0}, {"archived:false archived:all", 2},
		{"status:backlog status:done", 0}, {"tag:'", 0}, {"%", 0},
	} {
		rows, err := s.Items.List(item.Filter{Kind: "issue", Query: tc.query})
		if err != nil || len(rows) != tc.count {
			t.Errorf("%q: got %v, %v", tc.query, rows, err)
		}
		page, err := s.Items.Browse(t.Context(), item.Browse{Mode: "list", Query: tc.query})
		if err != nil || len(page.Items) != tc.count {
			t.Errorf("page %q: %v, %v", tc.query, page, err)
		}
		ids, err := s.Items.IssueIDs(tc.query)
		if err != nil || len(ids) != len(rows) {
			t.Fatalf("%q: IDs %v, %v", tc.query, ids, err)
		}
		for n, id := range ids {
			if id != rows[n].ID {
				t.Errorf("%q: ID %d, want %d", tc.query, id, rows[n].ID)
			}
		}
	}
}
