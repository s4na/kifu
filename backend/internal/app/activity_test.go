package app

import (
	"errors"
	"path/filepath"
	"slices"
	"testing"

	"github.com/s4na/kifu/internal/activity"
	"github.com/s4na/kifu/internal/comment"
	"github.com/s4na/kifu/internal/issue"
	"github.com/s4na/kifu/internal/item"
)

func TestActivityCommitsWithChange(t *testing.T) {
	s, err := openTest(filepath.Join(t.TempDir(), "activity.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	task, err := s.Items.Save(item.Item{Kind: "issue", Status: "todo", Title: "確認"})
	if err != nil {
		t.Fatal(err)
	}
	cli := New(s.DB.WithSource("cli"))
	task.Status = "done"
	task.Body = "資料"
	task.Tags = []string{"例"}
	updated, err := cli.Items.Save(task)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.Items.Save(task); !errors.Is(err, item.ErrConflict) {
		t.Fatal(err)
	}
	if _, err := s.Items.Save(updated); err != nil {
		t.Fatal(err)
	}
	a := item.Archive{ID: task.ID, Archived: true}
	for range 2 {
		if _, err := s.Items.Archive(a); err != nil {
			t.Fatal(err)
		}
	}
	rows, err := s.Activity.List(activity.ActivityFilter{ItemID: task.ID})
	if err != nil || len(rows.Activities) != 3 {
		t.Fatal(rows, err)
	}
	edit := rows.Activities[1]
	if edit.Source != "cli" || edit.FromStatus != "todo" || edit.ToStatus != "done" || !slices.Equal(edit.Fields, []string{"body", "status", "tags"}) {
		t.Fatal(edit)
	}
	older, err := s.Activity.List(activity.ActivityFilter{Source: "web", Before: edit.ID})
	if err != nil || len(older.Activities) != 1 || older.Activities[0].Action != "create" {
		t.Fatal(older, err)
	}
	if _, err := s.db.Exec("CREATE TRIGGER reject_log BEFORE INSERT ON activity BEGIN SELECT RAISE(ABORT, 'fail'); END"); err != nil {
		t.Fatal(err)
	}
	a.Archived = false
	if _, err := s.Items.Archive(a); err == nil {
		t.Fatal("expected log write error")
	}
	got, err := s.Items.Get("issue", task.ID)
	if err != nil || got.Archived == "" {
		t.Fatal("restore was not rolled back", got, err)
	}
	if _, err := s.Comments.Add(comment.NewComment{ItemID: task.ID, Body: "確認しました"}); err == nil {
		t.Fatal("履歴を保存できないのにコメントの投稿が成功しました")
	}
	comments, err := s.Comments.List(comment.CommentTarget{ItemID: task.ID})
	if err != nil || len(comments.Comments) != 0 {
		t.Fatal("履歴の保存に失敗したコメントが残っています", comments, err)
	}
}

func TestIssueUpdatedAfterCommit(t *testing.T) {
	db, err := openTest(filepath.Join(t.TempDir(), "hooks.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	var events []item.IssueUpdated
	db.DB.Publish = func(v any) { events = append(events, v.(item.IssueUpdated)) }
	s := New(db.DB.WithSource("mcp"))
	task, err := s.Items.Save(item.Item{Kind: "issue", Title: "確認", Status: "todo", RelatedURLs: []string{"https://example.org/task"}})
	if err != nil {
		t.Fatal(err)
	}
	task.Title = "修正"
	task, err = s.Items.Save(task)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.Items.Move(item.Move{ID: task.ID, Version: task.Version, Status: "done"}); err != nil {
		t.Fatal(err)
	}
	if len(events) != 2 || events[0].Issue.Title != "修正" || events[0].Issue.Status != "todo" || events[0].Source != "mcp" || !slices.Equal(events[0].Issue.RelatedURLs, task.RelatedURLs) || events[0].ToStatus != "" {
		t.Fatal(events)
	}
	if e := events[1]; e.Action != "move" || e.FromStatus != "todo" || e.ToStatus != "done" || e.Issue.Status != "done" {
		t.Fatal(e)
	}
	// Abort after recording the activity and capturing the event.
	if _, err := db.DB.Exec("CREATE TRIGGER reject_undo BEFORE INSERT ON item_undo BEGIN SELECT RAISE(ABORT, 'fail'); END"); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Items.Archive(item.Archive{ID: task.ID, Archived: true}); err == nil || len(events) != 2 {
		t.Fatal(err, events)
	}
}

func TestEditorTodoCompletionActivity(t *testing.T) {
	s, err := openTest(filepath.Join(t.TempDir(), "activity.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	task, err := s.Items.Save(item.Item{Kind: "issue", Title: "確認", Todos: []issue.Todo{{Title: "校正"}, {Title: "印刷", Done: true}}})
	if err != nil {
		t.Fatal(err)
	}
	save := func(want bool) {
		t.Helper()
		task, err = s.Items.Save(task)
		if err != nil {
			t.Fatal(err)
		}
		rows, err := s.Activity.List(activity.ActivityFilter{ItemID: task.ID})
		if err != nil || len(rows.Activities) == 0 {
			t.Fatal(rows, err)
		}
		edit := rows.Activities[0]
		if edit.Action != "edit" || !slices.Contains(edit.Fields, "todos") || slices.Contains(edit.Fields, "todo_completed") != want {
			t.Fatal(edit)
		}
	}
	task.Todos[1].Title = "出力"
	save(false)
	task.Todos[0].Done = true
	save(true)
	task.Todos[0].Done = false
	save(false)
	task.Todos[0].Done, task.Todos[1].Done = true, false
	save(true)
	if _, err := s.Items.CheckTodo(item.TodoCheck{ID: task.ID, Version: task.Version, Title: "校正", Done: false}); err != nil {
		t.Fatal(err)
	}
	rows, err := s.Activity.List(activity.ActivityFilter{ItemID: task.ID})
	if err != nil || len(rows.Activities) == 0 {
		t.Fatal(rows, err)
	}
	if _, err := s.Items.Undo(item.UndoRequest{ID: rows.Activities[0].ID}); err != nil {
		t.Fatal(err)
	}
	rows, err = s.Activity.List(activity.ActivityFilter{ItemID: task.ID})
	if err != nil || len(rows.Activities) == 0 || rows.Activities[0].Action != "undo" || !slices.Contains(rows.Activities[0].Fields, "todo_completed") {
		t.Fatal(rows, err)
	}
}
