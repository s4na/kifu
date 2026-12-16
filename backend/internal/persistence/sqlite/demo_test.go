package sqlite

import (
	"path/filepath"
	"reflect"
	"testing"

	"github.com/s4na/kifu/internal/domain/item"
)

func TestDemoReset(t *testing.T) {
	s, err := openTest(filepath.Join(t.TempDir(), "demo.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	snapshot := func() []item.Item {
		items, err := s.Items.List(item.Filter{Query: "archived:all"})
		if err != nil {
			t.Fatal(err)
		}
		return items
	}
	if err := s.SeedDemoIfEmpty(); err != nil {
		t.Fatal(err)
	}
	initial := snapshot()
	dates := map[string]bool{}
	for _, i := range initial {
		if i.Status == "done" && len(i.CompletedAt) >= 10 {
			dates[i.CompletedAt[:10]] = true
		}
	}
	if len(dates) < 2 {
		t.Fatal("expected demo completions on multiple days")
	}
	if len(initial) == 0 {
		t.Fatal("missing demo items")
	}
	if _, err := s.Items.Save(item.Item{Title: "追加", Kind: "issue", Tags: []string{"追加"}}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Items.Archive(item.Archive{ID: initial[0].ID, Archived: true}); err != nil {
		t.Fatal(err)
	}
	modified := snapshot()
	if reflect.DeepEqual(initial, modified) {
		t.Fatal("missing edits")
	}
	if err := s.SeedDemoIfEmpty(); err != nil || !reflect.DeepEqual(snapshot(), modified) {
		t.Fatal("CLI startup overwrote existing demo items", err)
	}
	bad := []byte("created_at: 2026-01-01T00:00:00Z\nitems:\n  - {id: 1, kind: issue, title: bad, parent_id: 99}\n")
	if err := s.resetDemo(bad); err == nil || !reflect.DeepEqual(snapshot(), modified) {
		t.Fatal("failed import lost edits")
	}
	if err := s.resetDemo(demoYAML); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(snapshot(), initial) {
		t.Fatal("reset did not restore the original data")
	}
}
