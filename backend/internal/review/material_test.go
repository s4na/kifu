package review_test

import (
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/s4na/kifu/internal/item"
	itemstore "github.com/s4na/kifu/internal/item/store"
	"github.com/s4na/kifu/internal/persistence/sqlite"
	"github.com/s4na/kifu/internal/review"
	reviewstore "github.com/s4na/kifu/internal/review/store"
)

func TestInteractiveReview(t *testing.T) {
	db, err := sqlite.Open(filepath.Join(t.TempDir(), "reviews.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	issue, err := item.New((&itemstore.Repository{DB: db}).Ports()).Save(item.Item{Kind: "issue", Title: "公開準備"})
	if err != nil {
		t.Fatal(err)
	}
	s := review.New(reviewstore.Repository{DB: db}, time.Now)
	input := review.NewReview{IssueID: issue.ID, Question: "公開方法を選んでください", Kind: "choice", Options: []string{"一括", "段階的"}, Format: "ui"}
	for _, body := range []string{"", "null", "{", `{"type":"html"}`, strings.Repeat("{\"type\":\"text\",\"text\":\"例\"}\n", 65), strings.Repeat("あ", 22000)} {
		input.Body = body
		if _, err := s.Create(input); err == nil {
			t.Fatal("invalid material accepted")
		}
	}
	input.Body = `{"type":"choice","label":"方法","id":"plan","options":["一括","段階的"]}
{"type":"matrix","source":"plan","rows":[{"id":"risk","label":"影響範囲","weight":3,"cells":[{"score":1,"reason":"全員"},{"score":4,"reason":"一部"}]}]}
{"type":"checklist","label":"公開条件","items":[{"id":"undo","label":"切り戻しを確認"}]}
{"type":"diff","label":"設定","text":"-percent=100\n+percent=10","when":["plan","段階的"]}
{"type":"text","text":"対象を順に増やします","when":["plan","段階的"]}`
	r, err := s.Create(input)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.Answer(review.AnswerReview{ID: r.ID, Answer: "未提示"}); err == nil {
		t.Fatal("unknown answer accepted")
	}
	const reason = "影響を限定できるため\n切り戻しを確認：OK"
	if _, err := s.Answer(review.AnswerReview{ID: r.ID, Answer: "段階的", Reason: reason}); err != nil {
		t.Fatal(err)
	}
	history, err := s.List(review.ReviewFilter{ID: r.ID, State: "answered"})
	if err != nil || len(history.Reviews) != 1 {
		t.Fatal(history, err)
	}
	got := history.Reviews[0]
	if got.Body != input.Body || got.Format != "ui" || got.Answer != "段階的" || got.Reason != reason {
		t.Fatal(got)
	}
}
