package app

import (
	"path/filepath"
	"reflect"
	"testing"
	"time"

	"github.com/s4na/kifu/internal/item"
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
	if err := s.loadDemo(bad, true); err == nil || !reflect.DeepEqual(snapshot(), modified) {
		t.Fatal("failed import lost edits")
	}
	if err := s.ResetDemo(); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(snapshot(), initial) {
		t.Fatal("reset did not restore the original data")
	}
}

func TestDemoDatesFollowLocalDay(t *testing.T) {
	s, err := openTest(filepath.Join(t.TempDir(), "demo.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	now := time.Date(2028, 1, 1, 1, 0, 0, 0, time.FixedZone("JST", 9*60*60))
	if err := s.loadDemo(demoData(now), true); err != nil {
		t.Fatal(err)
	}
	rows, err := s.Items.List(item.Filter{Query: "archived:all"})
	if err != nil {
		t.Fatal(err)
	}
	var past, present, future, resumed, completed, archived bool
	for _, row := range rows {
		past = past || row.Due == "2027-12-31"
		present = present || row.Due == "2028-01-01"
		future = future || row.ReleaseDate == "2028-01-07"
		resumed = resumed || row.ResumeDate == "2028-01-01"
		completed = completed || row.CompletedAt == "2027-12-30T05:00:00Z"
		archived = archived || row.Archived == "2027-12-30T08:00:00Z"
	}
	if !past || !present || !future || !resumed || !completed || !archived {
		t.Fatalf("shifted dates: past=%t today=%t future=%t resume=%t completed=%t archived=%t", past, present, future, resumed, completed, archived)
	}
}

func TestReopenSavedDemo(t *testing.T) {
	s, err := openTest(filepath.Join(t.TempDir(), "demo.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	// Old browser snapshots have no record of their seed day.
	if err := s.loadDemo(demoYAML, true); err != nil {
		t.Fatal(err)
	}
	get := func(id int64) item.Item {
		t.Helper()
		rows, err := s.Items.List(item.Filter{ID: id, Query: "archived:all"})
		if err != nil || len(rows) != 1 {
			t.Fatal(id, err)
		}
		return rows[0]
	}
	if _, err := s.Items.Archive(item.Archive{ID: 9, Archived: true, Reason: "保留"}); err != nil {
		t.Fatal(err)
	}
	archived := get(9)
	if _, err := s.Items.Archive(item.Archive{ID: 50, Archived: false}); err != nil {
		t.Fatal(err)
	}
	restored := get(50)
	edited := get(11)
	edited.Due = "2029-08-01"
	if _, err := s.Items.Save(edited); err != nil {
		t.Fatal(err)
	}
	added, err := s.Items.Save(item.Item{Kind: "issue", Title: "追加", Due: "2029-09-01"})
	if err != nil {
		t.Fatal(err)
	}
	now := time.Date(2028, 1, 1, 1, 0, 0, 0, time.FixedZone("JST", 9*60*60))
	for _, day := range []time.Time{now, now, now.AddDate(0, 0, 1), now.AddDate(0, 2, 0)} {
		if err := s.refreshDemoDates(day); err != nil {
			t.Fatal(err)
		}
		i := get(7)
		if i.Due != day.Format(time.DateOnly) || i.ReleaseDate != day.AddDate(0, 0, 6).Format(time.DateOnly) || i.PlannedStart != day.AddDate(0, 0, -1).Format(time.DateOnly) || get(12).Due != day.AddDate(0, 0, 1).Format(time.DateOnly) {
			t.Fatalf("stale sample on %s: %+v", day, i)
		}
		if !reflect.DeepEqual(get(9), archived) || !reflect.DeepEqual(get(50), restored) {
			t.Fatal("visitor archive or restore changed")
		}
		if get(11).Due != edited.Due || get(added.ID).Due != added.Due {
			t.Fatal("visitor dates changed")
		}
	}
}
