package sqlite

import (
	"path/filepath"
	"testing"

	"github.com/s4na/kifu/internal/app"
	"github.com/s4na/kifu/internal/domain/activity"
	"github.com/s4na/kifu/internal/domain/comment"
	"github.com/s4na/kifu/internal/domain/directory"
	"github.com/s4na/kifu/internal/domain/issue"
	"github.com/s4na/kifu/internal/domain/item"
	"github.com/s4na/kifu/internal/domain/notification"
	"github.com/s4na/kifu/internal/domain/review"
)

func notificationDB(t *testing.T) DB {
	t.Helper()
	db, err := Open(filepath.Join(t.TempDir(), "team.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	return db.WithDirectory("", directory.Directory{
		Users:  []directory.User{{ID: "a"}, {ID: "google:2"}, {ID: "c"}},
		Teams:  []directory.Group{{ID: "dev", Members: []string{"a", "google:2"}}},
		Groups: []directory.Group{{ID: "temp:1", Members: []string{"google:2", "c"}}},
	})
}

func TestNotificationRecipients(t *testing.T) {
	db := notificationDB(t)
	a := app.New(db.WithDirectory("a", db.directory))
	b := app.New(db.WithDirectory("google:2", db.directory))
	c := app.New(db.WithDirectory("c", db.directory))
	a.Items.Users = []string{"a", "google:2", "c"}
	i, err := a.Items.Save(item.Item{Kind: "issue", Title: "公開", Assignments: []issue.Assignment{{User: "google:2"}}})
	if err != nil {
		t.Fatal(err)
	}
	i.Assignments[0].Hours = 2
	if _, err := a.Items.Save(i); err != nil {
		t.Fatal(err)
	}
	root, err := a.Comments.Add(comment.NewComment{ItemID: i.ID, Body: "@{team:dev} @{user:google:2} @{group:temp:1} 確認をお願いします"})
	if err != nil || root.AuthorID != "a" {
		t.Fatal(root, err)
	}
	inbox := func(s app.Services, count int) []notification.Notification {
		t.Helper()
		list, err := s.Notifications.List(notification.NotificationFilter{})
		if err != nil || list.Unread != count || len(list.Notifications) != count {
			t.Fatal(list, err)
		}
		return list.Notifications
	}
	inbox(a, 0)
	inbox(c, 1)
	messages := inbox(b, 2)
	if messages[0].ActorID != "a" || messages[0].Kind != "mention" || messages[0].RelatedID != root.ID || messages[1].Kind != "assignment" {
		t.Fatal(messages)
	}
	mark := notification.ReadNotification{ID: messages[0].ID}
	if _, err := c.Notifications.Read(mark); err == nil {
		t.Fatal("別の受信者の通知を既読にできた")
	}
	if _, err := db.ListNotifications(notification.NotificationFilter{}); err == nil {
		t.Fatal("未ログインで受信箱を開けた")
	}
	inbox(b, 2)
	read, err := b.Notifications.Read(mark)
	if err != nil || read.Unread != 1 || read.Notifications[0].ReadAt == "" {
		t.Fatal(read, err)
	}
	again, err := b.Notifications.Read(mark)
	if err != nil || again.Unread != 1 || again.Notifications[0].ReadAt != read.Notifications[0].ReadAt {
		t.Fatal(again, err)
	}
	for _, text := range []string{"返信", "@{user:a} 再確認"} {
		if _, err := b.Comments.Add(comment.NewComment{ItemID: i.ID, ThreadID: root.ID, Body: text}); err != nil {
			t.Fatal(err)
		}
	}
	replies := inbox(a, 2)
	if replies[0].Kind != "mention" || replies[1].Kind != "reply" {
		t.Fatal(replies)
	}
	comments, err := a.Comments.List(comment.CommentTarget{ItemID: i.ID})
	if err != nil || len(comments.Comments) != 3 || comments.Comments[1].AuthorID != "google:2" {
		t.Fatal(comments, err)
	}
	events, err := a.Activity.List(activity.ActivityFilter{})
	if err != nil || len(events.Activities) == 0 || events.Activities[0].ActorID != "google:2" {
		t.Fatal(events, err)
	}
}

func TestDirectedReview(t *testing.T) {
	db := notificationDB(t)
	a := app.New(db.WithDirectory("a", db.directory))
	b := app.New(db.WithDirectory("google:2", db.directory))
	i, err := a.Items.Save(item.Item{Kind: "issue", Title: "原稿"})
	if err != nil {
		t.Fatal(err)
	}
	in := review.NewReview{IssueID: i.ID, ReviewerID: "missing", Question: "公開しますか"}
	if _, err := a.Reviews.Create(in); err == nil {
		t.Fatal("不明な回答者を指定できた")
	}
	in.ReviewerID = "google:2"
	r, err := a.Reviews.Create(in)
	if err != nil || r.RequesterID != "a" {
		t.Fatal(r, err)
	}
	pending, err := b.Reviews.List(review.ReviewFilter{Mine: true})
	if err != nil || len(pending.Reviews) != 1 || pending.Reviews[0].ID != r.ID {
		t.Fatal(pending, err)
	}
	if other, err := a.Reviews.List(review.ReviewFilter{Mine: true}); err != nil || len(other.Reviews) != 0 {
		t.Fatal(other, err)
	}
	list, err := b.Notifications.List(notification.NotificationFilter{})
	if err != nil || list.Unread != 1 || list.Notifications[0].Kind != "review" {
		t.Fatal(list, err)
	}
	input := review.AnswerReview{ID: r.ID, Answer: "approve"}
	answer, err := b.Reviews.Answer(input)
	if err != nil || answer.AnswererID != "google:2" {
		t.Fatal(answer, err)
	}
	if _, err := b.Reviews.Answer(input); err == nil {
		t.Fatal("重複回答できた")
	}
	history, err := a.Reviews.List(review.ReviewFilter{State: "answered"})
	if err != nil || len(history.Reviews) != 1 || history.Reviews[0].AnswererID != "google:2" || history.Reviews[0].RequesterID != "a" {
		t.Fatal(history, err)
	}
	list, err = a.Notifications.List(notification.NotificationFilter{})
	if err != nil || list.Unread != 1 || list.Notifications[0].Kind != "answer" || list.Notifications[0].RelatedID != r.ID {
		t.Fatal(list, err)
	}
}

func TestNotificationFailureRollsBackComment(t *testing.T) {
	db := notificationDB(t)
	a := app.New(db.WithDirectory("a", db.directory))
	i, err := a.Items.Save(item.Item{Kind: "issue", Title: "原稿"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.db.Exec("CREATE TRIGGER fail_delivery BEFORE INSERT ON notifications BEGIN SELECT RAISE(ABORT,'reject'); END"); err != nil {
		t.Fatal(err)
	}
	if _, err := a.Comments.Add(comment.NewComment{ItemID: i.ID, Body: "@{user:c} 相談"}); err == nil {
		t.Fatal("通知作成の失敗が無視された")
	}
	comments, err := a.Comments.List(comment.CommentTarget{ItemID: i.ID})
	if err != nil || len(comments.Comments) != 0 {
		t.Fatal(comments, err)
	}
}
