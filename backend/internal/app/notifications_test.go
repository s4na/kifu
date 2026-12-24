package app

import (
	"path/filepath"
	"testing"

	"github.com/s4na/kifu/internal/activity"
	"github.com/s4na/kifu/internal/comment"
	"github.com/s4na/kifu/internal/directory"
	"github.com/s4na/kifu/internal/issue"
	"github.com/s4na/kifu/internal/item"
	"github.com/s4na/kifu/internal/notification"
	"github.com/s4na/kifu/internal/persistence/sqlite"
	"github.com/s4na/kifu/internal/review"
)

func notificationDB(t *testing.T) (sqlite.DB, directory.Directory) {
	t.Helper()
	db, err := sqlite.Open(filepath.Join(t.TempDir(), "team.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	return db, directory.Directory{
		Users:  []directory.User{{ID: "a"}, {ID: "google:2"}, {ID: "c"}},
		Teams:  []directory.Group{{ID: "dev", Members: []string{"a", "google:2"}}},
		Groups: []directory.Group{{ID: "temp:1", Members: []string{"google:2", "c"}}},
	}
}

//declscope:shared // Integration tests use the same member setup.
func member(db sqlite.DB, id string, d directory.Directory) Services {
	s := New(db)
	s.bind(id, d)
	return s
}

func TestNotificationRecipients(t *testing.T) {
	db, roster := notificationDB(t)
	a := member(db, "a", roster)
	b := member(db, "google:2", roster)
	c := member(db, "c", roster)
	a.Items.Users = []string{"a", "google:2", "c"}
	i, err := a.Items.Save(item.Item{Kind: "issue", Title: "公開", Assignments: []issue.Assignment{{User: "google:2"}}})
	if err != nil {
		t.Fatal(err)
	}
	i.Assignments[0].ActualHours = 2
	if _, err := a.Items.Save(i); err != nil {
		t.Fatal(err)
	}
	root, err := a.Comments.Add(comment.NewComment{ItemID: i.ID, Body: "@{team:dev} @{user:google:2} @{group:temp:1} 確認をお願いします"})
	if err != nil || root.AuthorID != "a" {
		t.Fatal(root, err)
	}
	inbox := func(s Services, count int) []notification.Notification {
		t.Helper()
		list, err := s.Notifications.List(notification.NotificationFilter{})
		if err != nil || list.Unread != count || len(list.Notifications) != count {
			t.Fatal(list, err)
		}
		return list.Notifications
	}
	inbox(a, 0)
	other := inbox(c, 1)
	messages := inbox(b, 2)
	if messages[0].ActorID != "a" || messages[0].Kind != "mention" || messages[0].RelatedID != root.ID || messages[1].Kind != "assignment" {
		t.Fatal(messages)
	}
	mark := notification.ReadNotification{ID: messages[0].ID}
	if _, err := c.Notifications.Read(mark); err == nil {
		t.Fatal("別の受信者の通知を既読にできた")
	}
	if _, err := New(db).Notifications.List(notification.NotificationFilter{}); err == nil {
		t.Fatal("未ログインで受信箱を開けた")
	}
	if _, err := b.Notifications.Read(notification.ReadNotification{IDs: []int64{messages[0].ID, other[0].ID}}); err == nil {
		t.Fatal("別の受信者を含む既読処理が成功した")
	}
	inbox(c, 1)
	inbox(b, 2)
	read, err := b.Notifications.Read(mark)
	if err != nil || read.Unread != 1 || read.Notifications[0].ReadAt == "" {
		t.Fatal(read, err)
	}
	again, err := b.Notifications.Read(mark)
	if err != nil || again.Unread != 1 || again.Notifications[0].ReadAt != read.Notifications[0].ReadAt {
		t.Fatal(again, err)
	}
	batch, err := b.Notifications.Read(notification.ReadNotification{IDs: []int64{messages[0].ID, messages[1].ID}})
	if err != nil || batch.Unread != 0 || batch.Notifications[0].ReadAt != read.Notifications[0].ReadAt {
		t.Fatal(batch, err)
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
	db, roster := notificationDB(t)
	a := member(db, "a", roster)
	b := member(db, "google:2", roster)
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
	db, roster := notificationDB(t)
	a := member(db, "a", roster)
	i, err := a.Items.Save(item.Item{Kind: "issue", Title: "原稿"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec("CREATE TRIGGER fail_delivery BEFORE INSERT ON notifications BEGIN SELECT RAISE(ABORT,'reject'); END"); err != nil {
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

func TestRecurringAssignmentNotification(t *testing.T) {
	db, roster := notificationDB(t)
	author := member(db, "a", roster)
	author.Items.Users = []string{"a", "google:2"}
	assignee := member(db, "google:2", roster)
	first, err := author.Items.Save(item.Item{
		Kind: "issue", Title: "日報", Status: "todo", Due: "2028-02-28", Recurrence: "daily",
		Assignments: []issue.Assignment{{User: "a"}, {User: "google:2"}},
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := author.Items.Move(item.Move{ID: first.ID, Version: first.Version, Status: "done"}); err != nil {
		t.Fatal(err)
	}
	pending, err := author.Items.List(item.Filter{Kind: "issue", Query: "status:todo"})
	if err != nil || len(pending) != 1 || pending[0].ID == first.ID {
		t.Fatal(pending, err)
	}
	inbox, err := assignee.Notifications.List(notification.NotificationFilter{})
	if err != nil || inbox.Unread != 2 || len(inbox.Notifications) != 2 {
		t.Fatal(inbox, err)
	}
	for n, id := range []int64{pending[0].ID, first.ID} {
		msg := inbox.Notifications[n]
		if msg.Kind != "assignment" || msg.ActorID != "a" || msg.ItemID != id {
			t.Fatal(msg)
		}
	}
	own, err := author.Notifications.List(notification.NotificationFilter{})
	if err != nil || len(own.Notifications) != 0 {
		t.Fatal(own, err)
	}
}
