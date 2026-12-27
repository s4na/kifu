package app

import (
	"path/filepath"
	"slices"
	"testing"

	"github.com/s4na/kifu/internal/activity"
	"github.com/s4na/kifu/internal/issue"
	"github.com/s4na/kifu/internal/item"
	"github.com/s4na/kifu/internal/review"
)

func TestAssignments(t *testing.T) {
	db, err := openTest(filepath.Join(t.TempDir(), "work.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err := db.Configure("test", []byte("users: [XXX XX, X XX, XXX XX]")); err != nil || len(db.Config.Users) != 2 {
		t.Fatal(err)
	}
	rows := []issue.Assignment{{User: "XXX XX", ActualHours: 2.5}, {User: "X XX", ActualHours: 1}}
	for _, bad := range [][]issue.Assignment{{rows[0], rows[0]}, {{User: "未登録", ActualHours: 1}}, {{User: "XXX XX", ActualHours: -1}}} {
		if _, err := db.Items.Save(item.Item{Kind: "issue", Title: "テスト", Assignments: bad}); err == nil {
			t.Fatal("invalid assignments accepted")
		}
	}
	if _, err := db.Items.Save(item.Item{Kind: "project", Title: "テスト", Assignments: rows}); err == nil {
		t.Fatal("project assignment")
	}
	i, err := db.Items.Save(item.Item{Kind: "issue", Title: "テスト", Assignments: rows})
	if err != nil {
		t.Fatal(err)
	}
	if err := db.Configure("test", []byte("users: [XXX XX]")); err != nil {
		t.Fatal(err)
	}
	i.Assignments = nil
	i.Status = "waiting"
	i, err = db.Items.Save(i)
	if err != nil || !slices.Equal(i.Assignments, rows) {
		t.Fatal(i, err)
	}
	i.Assignments = []issue.Assignment{}
	if _, err := db.Items.Save(i); err != nil {
		t.Fatal(err)
	}
	current, err := db.Items.Get("issue", i.ID)
	if err != nil || len(current.Assignments) > 0 {
		t.Fatal(current, err)
	}
	events, err := db.Activity.List(activity.ActivityFilter{ItemID: i.ID})
	if err != nil || len(events.Activities) == 0 || !slices.Equal(events.Activities[0].Fields, []string{"assignments"}) {
		t.Fatal(events, err)
	}
	if _, err := db.Items.Undo(item.UndoRequest{ID: events.Activities[0].ID}); err != nil {
		t.Fatal(err)
	}
	restored, err := db.Items.Get("issue", i.ID)
	if err != nil || !slices.Equal(restored.Assignments, rows) {
		t.Fatal(restored, err)
	}
}

func TestDemoCoverage(t *testing.T) {
	db, err := openTest(filepath.Join(t.TempDir(), "demo.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err := db.Configure("demo", nil); err != nil {
		t.Fatal(err)
	}
	if err := db.ResetDemo(); err != nil {
		t.Fatal(err)
	}
	issues, err := db.Items.List(item.Filter{Kind: "issue"})
	if err != nil || len(issues) < 30 {
		t.Fatal(err)
	}
	shared := 0
	for _, i := range issues {
		if len(i.Assignments) == 0 || i.Body == "" || len(i.Todos) == 0 || i.PlannedStart == "" || i.Due == "" {
			t.Fatalf("incomplete issue %d", i.ID)
		}
		if err := issue.ValidateAssignments(i.Assignments, nil, db.Config.Users); err != nil {
			t.Fatal(err)
		}
		if len(i.Assignments) > 1 {
			shared++
		}
	}
	if shared < 2 {
		t.Fatal("missing shared work")
	}
	answers, err := db.Reviews.List(review.ReviewFilter{State: "answered"})
	if err != nil || len(answers.Reviews) == 0 {
		t.Fatal(err)
	}
	events, err := db.Activity.List(activity.ActivityFilter{})
	if err != nil || len(events.Activities) == 0 {
		t.Fatal(err)
	}
}

func TestPersonalActualHours(t *testing.T) {
	db, err := openTest(filepath.Join(t.TempDir(), "work.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err := db.Configure("personal", nil); err != nil {
		t.Fatal(err)
	}
	i, err := db.Items.Save(item.Item{Kind: "issue", Title: "記録", Status: "done"})
	if err != nil || len(i.Assignments) != 0 {
		t.Fatal(i, err)
	}
	// Existing estimates must never count as time worked.
	if _, err = db.DB.Exec(`UPDATE items SET assignments='[{"user":"自分","hours":4}]' WHERE id=?`, i.ID); err != nil {
		t.Fatal(err)
	}
	i, err = db.Items.Get("issue", i.ID)
	if err != nil || !slices.Equal(i.Assignments, []issue.Assignment{{User: "自分"}}) {
		t.Fatal(i, err)
	}
	i.Assignments[0].ActualHours = 1.25
	if _, err = db.Items.Save(i); err != nil {
		t.Fatal(err)
	}
	stored, err := db.Items.Get("issue", i.ID)
	if err != nil || !slices.Equal(stored.Assignments, i.Assignments) {
		t.Fatal(stored, err)
	}
}
