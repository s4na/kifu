package app

import (
	"errors"
	"path/filepath"
	"slices"
	"testing"

	"github.com/s4na/kifu/internal/activity"
	"github.com/s4na/kifu/internal/calendar"
	"github.com/s4na/kifu/internal/issue"
	"github.com/s4na/kifu/internal/item"
	"github.com/s4na/kifu/internal/recurrence"
)

func TestRecurringIssue(t *testing.T) {
	db, err := openTest(filepath.Join(t.TempDir(), "monthly.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err := db.Configure("test", []byte("users: [アオ]")); err != nil {
		t.Fatal(err)
	}

	save := func(i item.Item) item.Item {
		t.Helper()
		saved, err := db.Items.Save(i)
		if err != nil {
			t.Fatal(err)
		}
		return saved
	}
	parent := save(item.Item{Kind: "project", Title: "月次業務"})
	first := save(item.Item{
		Kind: "issue", Title: "月次報告", Parent: parent.ID, Body: "今月分を集計", Status: "todo",
		Priority: "high", Recurrence: "monthly", Due: "2028-01-31",
		PlannedStart: "2028-01-28", PlannedEnd: "2028-01-31", ResumeDate: "2028-01-30", ReleaseDate: "2028-01-31",
		Assignments: []issue.Assignment{{User: "アオ", ActualHours: 2}}, Todos: []issue.Todo{{Title: "集計", Done: true}},
		RelatedURLs: []string{"https://example.org/reports"}, Tags: []string{"経理"},
	})
	pending := func(expectedDue string) item.Item {
		t.Helper()
		rows, err := db.Items.List(item.Filter{Kind: "issue", Query: "status:todo"})
		if err != nil || len(rows) != 1 {
			t.Fatal(rows, err)
		}
		row := rows[0]
		if row.Due != expectedDue || row.Recurrence != "monthly" || row.Priority != "high" ||
			row.Parent != parent.ID || row.Body != first.Body || row.Title != first.Title || row.CreatedAt == "" || row.CompletedAt != "" ||
			row.PlannedStart != "" || row.PlannedEnd != "" || row.ReleaseDate != "" || row.ResumeDate != "" ||
			!slices.Equal(row.Todos, []issue.Todo{{Title: "集計"}}) || !slices.Equal(row.Assignments, []issue.Assignment{{User: "アオ"}}) ||
			!slices.Equal(row.RelatedURLs, first.RelatedURLs) || !slices.Equal(row.Tags, first.Tags) {
			t.Fatal(row)
		}
		return row
	}
	move := item.Move{ID: first.ID, Version: first.Version, Status: "done"}
	if _, err := db.Items.Move(move); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Items.Move(move); !errors.Is(err, item.ErrConflict) {
		t.Fatal("stale completion", err)
	}
	second := pending("2028-02-29")
	events, err := db.Activity.List(activity.ActivityFilter{ItemID: first.ID})
	if err != nil || len(events.Activities) == 0 {
		t.Fatal(events, err)
	}
	if _, err := db.Items.Undo(item.UndoRequest{ID: events.Activities[0].ID}); err != nil {
		t.Fatal(err)
	}
	reopened, err := db.Items.Get("issue", first.ID)
	if err != nil || reopened.Status != "todo" || reopened.Recurrence != "monthly" || reopened.Priority != "high" {
		t.Fatal(reopened, err)
	}
	if _, err := db.Items.Update(item.ItemUpdate{ID: first.ID, Version: reopened.Version, Status: new("done")}); err != nil {
		t.Fatal(err)
	}
	if pending("2028-02-29").ID != second.ID {
		t.Fatal("successor replaced")
	}

	second.Status = "done"
	save(second)
	third := pending("2028-03-31")
	third.Due = "2028-03-24"
	third.Status = "done"
	save(third)
	fourth := pending("2028-04-24")
	fourth.Recurrence = ""
	fourth.Status = "done"
	save(fourth)
	if rows, err := db.Items.List(item.Filter{Kind: "issue"}); err != nil || len(rows) != 4 {
		t.Fatal(rows, err)
	}
}

func TestPriorityAndRecurrenceValidation(t *testing.T) {
	for _, input := range []item.Item{
		{Kind: "issue", Title: "例", Priority: "highest"},
		{Kind: "project", Title: "例", Priority: "low"},
		{Kind: "issue", Title: "例", Recurrence: "weekly"},
		{Kind: "issue", Title: "例", Recurrence: "sometimes", Due: "2027-01-01"},
		{Kind: "project", Title: "例", Recurrence: "daily"},
	} {
		if _, err := item.Normalize(input); err == nil {
			t.Errorf("accepted %+v", input)
		}
	}
	for _, tc := range []struct{ rule, due, next string }{
		{"daily", "2027-12-31", "2028-01-01"},
		{"weekdays", "2027-12-31", "2028-01-03"},
		{"weekly", "2027-12-31", "2028-01-07"},
		{"monthly", "2027-01-30", "2027-02-28"},
	} {
		if got, _, err := recurrence.NextDue(tc.due, tc.rule, 0); err != nil || got != tc.next {
			t.Errorf("%+v: got %s, %v", tc, got, err)
		}
	}
}

func TestCalendarPreviewAndCompletion(t *testing.T) {
	db, err := openTest(filepath.Join(t.TempDir(), "calendar.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	c := recurrence.StandardCalendar()
	c.Name = "夏季休業"
	c.Holidays = []string{"2027-08-02..2027-08-04"}
	c.Open = []string{"2027-08-07"}
	c, err = db.Calendars.SaveCalendar(c)
	if err != nil {
		t.Fatal(err)
	}
	if c.ID != 1 {
		t.Fatal(c)
	}
	if _, err := db.Calendars.SaveCalendar(c); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Calendars.SaveCalendar(c); !errors.Is(err, item.ErrConflict) {
		t.Fatal(err)
	}
	for _, tc := range []struct{ due, want string }{{"2027-07-30", "2027-08-05"}, {"2027-08-06", "2027-08-07"}} {
		preview, err := db.Calendars.PreviewRecurrence(calendar.PreviewRequest{Due: tc.due, Recurrence: "business;calendar=1"})
		if err != nil || len(preview.Dates) != 5 || preview.Dates[0] != tc.want {
			t.Fatal(preview, err)
		}
	}
	i := item.Item{Kind: "issue", Title: "月末集計", Status: "todo", Due: "2027-07-01", Recurrence: "monthly;day=1;adjust=previous;calendar=99"}
	if _, err := db.Items.Save(i); err == nil {
		t.Fatal("unknown calendar accepted")
	}
	i.Recurrence = "monthly;day=1;adjust=previous;calendar=1;until=2027-09-01"
	first, err := db.Items.Save(i)
	if err != nil {
		t.Fatal(err)
	}
	current := first
	for _, want := range []string{"2027-07-30", "2027-09-01", ""} {
		preview, err := db.Calendars.PreviewRecurrence(calendar.PreviewRequest{ID: current.ID, Due: current.Due, Recurrence: current.Recurrence})
		if err != nil {
			t.Fatal(err)
		}
		current.Status = "done"
		if _, err := db.Items.Save(current); err != nil {
			t.Fatal(err)
		}
		pending, err := db.Items.List(item.Filter{Kind: "issue", Query: "status:todo"})
		if err != nil {
			t.Fatal(err)
		}
		if want == "" {
			if len(pending) != 0 || len(preview.Dates) != 0 {
				t.Fatal(pending, preview)
			}
			break
		}
		if len(pending) != 1 || pending[0].Due != want || len(preview.Dates) == 0 || preview.Dates[0] != want {
			t.Fatal(pending, preview)
		}
		current = pending[0]
	}
}

func TestUpdatingEndDatePreservesMonthAfterHoliday(t *testing.T) {
	db, err := openTest(filepath.Join(t.TempDir(), "month.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	_, err = db.Items.Save(item.Item{Kind: "issue", Title: "締め", Due: "2027-01-31", Recurrence: "monthly;last=1;adjust=next", Status: "done"})
	if err != nil {
		t.Fatal(err)
	}
	rows, err := db.Items.List(item.Filter{Kind: "issue", Query: "status:todo"})
	if err != nil || len(rows) != 1 || rows[0].Due != "2027-03-01" {
		t.Fatal(rows, err)
	}
	next := rows[0]
	p, err := db.Calendars.PreviewRecurrence(calendar.PreviewRequest{ID: next.ID, Due: next.Due, Recurrence: next.Recurrence + ";until=2027-03-31"})
	if err != nil || !slices.Equal(p.Dates, []string{"2027-03-31"}) {
		t.Fatal(p, err)
	}
}
