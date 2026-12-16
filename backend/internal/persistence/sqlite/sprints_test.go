package sqlite

import (
	"path/filepath"
	"testing"

	"github.com/s4na/kifu/internal/domain/item"
	"github.com/s4na/kifu/internal/domain/sprint"
)

func TestSprintPlanning(t *testing.T) {
	path := filepath.Join(t.TempDir(), "plan.db")
	db, err := openTest(path)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	defaults := sprint.SprintSettings{StartDay: 3, Weeks: 1}
	if v, err := db.Sprints.Load(); err != nil || v != defaults {
		t.Fatal(v, err)
	}
	for _, v := range []sprint.SprintSettings{{StartDay: 7, Weeks: 1}, {StartDay: 0, Weeks: 3}} {
		if _, err := db.Sprints.Save(v); err == nil {
			t.Fatal(v)
		}
	}
	a, b := "2026-12-30", "2027-01-12"
	for _, pair := range [][2]string{{"", b}, {a, ""}, {b, a}, {"2026-02-30", b}} {
		if _, err := db.Items.Save(item.Item{Title: "invalid", Kind: "issue", PlannedStart: pair[0], PlannedEnd: pair[1]}); err == nil {
			t.Fatal(pair)
		}
	}
	if _, err := db.Items.Save(item.Item{Title: "view", Kind: "view", Mode: "list", PlannedStart: a, PlannedEnd: b}); err == nil {
		t.Fatal("view accepted a period")
	}
	var saved []item.Item
	for _, kind := range []string{"initiative", "project", "issue"} {
		i, err := db.Items.Save(item.Item{Title: kind, Kind: kind, PlannedStart: a, PlannedEnd: b})
		if err != nil {
			t.Fatal(err)
		}
		saved = append(saved, i)
	}
	changed := sprint.SprintSettings{StartDay: 1, Weeks: 2}
	if _, err := db.Sprints.Save(changed); err != nil {
		t.Fatal(err)
	}
	other, err := openTest(path)
	if err != nil {
		t.Fatal(err)
	}
	defer other.Close()
	if v, err := other.Sprints.Load(); err != nil || v != changed {
		t.Fatal(v, err)
	}
	for _, i := range saved {
		got, err := other.Items.Get(i.Kind, i.ID)
		if err != nil || got.PlannedStart != a || got.PlannedEnd != b {
			t.Fatal(got, err)
		}
		got.PlannedStart, got.PlannedEnd = "", ""
		if _, err := other.Items.Save(got); err != nil {
			t.Fatal(err)
		}
		got, err = db.Items.Get(i.Kind, i.ID)
		if err != nil || got.PlannedStart != "" || got.PlannedEnd != "" {
			t.Fatal(got, err)
		}
	}
	if err := db.DB.ResetDemo(); err != nil {
		t.Fatal(err)
	}
	if v, err := db.Sprints.Load(); err != nil || v != defaults {
		t.Fatal(v, err)
	}
}
