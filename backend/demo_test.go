package main

import (
	"path/filepath"
	"reflect"
	"testing"
)

func TestDemoReset(t *testing.T) {
	s, err := openStore(filepath.Join(t.TempDir(), "demo.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	snapshot := func() []Item {
		items, err := s.list(Filter{Query: "archived:all"})
		if err != nil {
			t.Fatal(err)
		}
		return items
	}
	if err := s.resetDemo(demoYAML); err != nil {
		t.Fatal(err)
	}
	initial := snapshot()
	if len(initial) == 0 {
		t.Fatal("missing demo items")
	}
	if _, err := s.save(Item{Title: "追加", Kind: "issue", Tags: []string{"追加"}}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.archive(Archive{initial[0].ID, true}); err != nil {
		t.Fatal(err)
	}
	modified := snapshot()
	if reflect.DeepEqual(initial, modified) {
		t.Fatal("missing edits")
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
