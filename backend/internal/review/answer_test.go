package review_test

import (
	"errors"
	"path/filepath"
	"reflect"
	"testing"
	"time"

	"github.com/s4na/kifu/internal/item"
	itemstore "github.com/s4na/kifu/internal/item/store"
	"github.com/s4na/kifu/internal/persistence/sqlite"
	"github.com/s4na/kifu/internal/review"
	reviewstore "github.com/s4na/kifu/internal/review/store"
)

func TestReviewHistory(t *testing.T) {
	path := filepath.Join(t.TempDir(), "reviews.db")
	firstDB, err := sqlite.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer firstDB.Close()
	secondDB, err := sqlite.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer secondDB.Close()
	items := item.New((&itemstore.Repository{DB: firstDB}).Ports())
	a, b := review.New(reviewstore.Repository{DB: firstDB}, time.Now), review.New(reviewstore.Repository{DB: secondDB}, time.Now)

	issue, err := items.Save(item.Item{Kind: "issue", Title: "公開準備", Status: "in_progress"})
	if err != nil {
		t.Fatal(err)
	}
	other, err := items.Save(item.Item{Kind: "issue", Title: "告知"})
	if err != nil {
		t.Fatal(err)
	}
	first, err := a.Create(review.NewReview{
		Platform: "github", Path: "example/books/pull/12", IssueID: issue.ID, Question: "公開日を選んでください", Body: "<p>候補日</p>",
		Format: "html", Kind: "choice", Options: []string{"月曜", "水曜"},
	})
	if err != nil {
		t.Fatal(err)
	}
	second, err := a.Create(review.NewReview{IssueID: issue.ID, Question: "告知文を承認しますか", Body: "公開のお知らせ"})
	if err != nil {
		t.Fatal(err)
	}
	next := review.NewReview{IssueID: issue.ID, PreviousID: first.ID, Question: "公開日の再確認", Body: "日程を変更します"}
	if _, err := a.Create(next); err == nil {
		t.Fatal("未回答の確認に再依頼できた")
	}

	// 2つの接続で同じ依頼を読み、一方が回答した後に古い内容で保存する。
	before, err := b.List(review.ReviewFilter{ID: first.ID})
	if err != nil || !reflect.DeepEqual(before.Reviews, []review.Review{first}) {
		t.Fatal(before, err)
	}
	if _, err := a.Answer(review.AnswerReview{ID: first.ID, Answer: "金曜"}); err == nil {
		t.Fatal("選択肢にない値が保存された")
	}
	answered, err := a.Answer(review.AnswerReview{ID: first.ID, Answer: "水曜", Reason: "準備期間を確保"})
	if err != nil || answered.Answer != "水曜" || answered.Reason != "準備期間を確保" || answered.AnsweredAt == "" {
		t.Fatal(answered, err)
	}
	stale := before.Reviews[0]
	stale.Answer, stale.AnsweredAt = "月曜", answered.AnsweredAt
	if _, err := (reviewstore.Repository{DB: secondDB}).RecordAnswer(stale); !errors.Is(err, review.ErrAnswered) {
		t.Fatal("二重回答", err)
	}
	pending, err := b.List(review.ReviewFilter{})
	if err != nil || len(pending.Reviews) != 1 || pending.Reviews[0].ID != second.ID {
		t.Fatal(pending, err)
	}

	counts, err := b.Counts()
	if err != nil || len(counts) != 1 || counts[0].IssueID != issue.ID || counts[0].Count != 1 {
		t.Fatal(counts, err)
	}
	next.IssueID = other.ID
	if _, err := a.Create(next); err == nil {
		t.Fatal("別のIssueから再依頼できた")
	}
	next.IssueID = issue.ID
	retry, err := a.Create(next)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := b.Create(next); err == nil {
		t.Fatal("同じ確認に2回再依頼できた")
	}
	got, err := b.List(review.ReviewFilter{ID: retry.ID})
	if err != nil || len(got.Reviews) != 1 || got.Reviews[0].PreviousID != first.ID {
		t.Fatal(got, err)
	}
	for _, q := range []string{"platform:github path:example/books state:answered", "公開日 水曜 確保", "answered:" + answered.AnsweredAt[:7]} {
		found, err := b.List(review.ReviewFilter{Query: q})
		if err != nil || len(found.Reviews) != 1 || found.Reviews[0].ID != first.ID || found.Reviews[0].NextID != retry.ID {
			t.Fatal(q, found, err)
		}
	}
	for _, q := range []string{"path:example/book", "state:pending 水曜", "platform:notion", "%"} {
		found, err := b.List(review.ReviewFilter{Query: q})
		if err != nil || len(found.Reviews) != 0 {
			t.Fatal(q, found, err)
		}
	}
	if _, err := b.List(review.ReviewFilter{Query: "answered:2026-13"}); err == nil {
		t.Fatal("invalid month")
	}
	answered.NextID = retry.ID
	history, err := b.List(review.ReviewFilter{IssueID: issue.ID, State: "answered"})
	if err != nil || !reflect.DeepEqual(history.Reviews, []review.Review{answered}) {
		t.Fatal(history, err)
	}
	current, err := item.New((&itemstore.Repository{DB: secondDB}).Ports()).Get("issue", issue.ID)
	if err != nil || current.Version != issue.Version || current.Status != issue.Status {
		t.Fatal(current, err)
	}
}
