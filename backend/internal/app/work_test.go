package app

import (
	"path/filepath"
	"testing"

	"github.com/s4na/kifu/internal/activity"
	"github.com/s4na/kifu/internal/issue"
	"github.com/s4na/kifu/internal/item"
)

func TestWorkReportAndArchive(t *testing.T) {
	db, err := openTest(filepath.Join(t.TempDir(), "logs.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err := db.Configure("test", []byte("users: [A, B]")); err != nil {
		t.Fatal(err)
	}
	s := db.Items
	project, err := s.Save(item.Item{Title: "Project", Kind: "project"})
	if err != nil {
		t.Fatal(err)
	}
	parent, err := s.Save(item.Item{Title: "Parent", Kind: "issue", Parent: project.ID})
	if err != nil {
		t.Fatal(err)
	}
	i, err := s.Save(item.Item{Title: "Task", Kind: "issue", Parent: parent.ID, Assignments: []issue.Assignment{{User: "A", ActualHours: 5}, {User: "B", ActualHours: 3}}})
	if err != nil {
		t.Fatal(err)
	}
	w, err := s.SaveWork(item.WorkLog{User: "A", Start: "2026-01-31T09:07", End: "2026-01-31T10:23", IssueID: i.ID})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.SaveWork(item.WorkLog{User: "A", Start: w.Start, End: w.End}); err == nil {
		t.Fatal("overlap")
	}
	if _, err := s.SaveWork(item.WorkLog{User: "B", Start: w.Start, End: w.End}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.SaveWork(item.WorkLog{User: "A", Start: w.End, End: "2026-02-01T00:12"}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Archive(item.Archive{ID: i.ID, Archived: true, Reason: "duplicate"}); err != nil {
		t.Fatal(err)
	}
	r, err := s.Work(item.WorkQuery{User: "A", Month: "2026-01"})
	if err != nil || r.Minutes != 1440-547 || len(r.Totals) != 3 || r.Totals[0].Minutes != 76 || r.Totals[0].Hours != 76.0/60 || !r.Totals[2].Archived {
		t.Fatal(r, err)
	}
	r, err = s.Work(item.WorkQuery{User: "A", Month: "2026-02"})
	if err != nil || r.Minutes != 12 {
		t.Fatal(r, err)
	}
	if _, err := s.Archive(item.Archive{ID: i.ID}); err != nil {
		t.Fatal(err)
	}
	history, err := db.Activity.List(activity.ActivityFilter{ItemID: i.ID})
	if err != nil || len(history.Activities) < 2 || history.Activities[1].Reason != "duplicate" {
		t.Fatal(history, err)
	}
	w.IssueID = 0
	if _, err := s.SaveWork(w); err != nil {
		t.Fatal(err)
	}
	r, err = s.Work(item.WorkQuery{User: "A", Month: "2026-01"})
	if err != nil || r.Totals[0].Hours != 5 || r.Totals[0].Minutes != 0 {
		t.Fatal(r, err)
	}
}
