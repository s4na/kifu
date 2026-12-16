package app

import (
	"errors"
	"path/filepath"
	"slices"
	"testing"

	"github.com/s4na/kifu/internal/activity"
	"github.com/s4na/kifu/internal/comment"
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
