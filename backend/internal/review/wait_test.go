package review

import (
	"path/filepath"
	"strings"
	"testing"

	"github.com/s4na/kifu/internal/item"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

func TestChoiceDelivery(t *testing.T) {
	db, err := sqlite.Open(filepath.Join(t.TempDir(), "decisions.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	issue, err := (item.Service{DB: db}).Save(item.Item{Kind: "issue", Title: "一覧"})
	if err != nil {
		t.Fatal(err)
	}
	s := Service{DB: db}
	create := func(question string) Review {
		r, err := s.Create(NewReview{IssueID: issue.ID, Question: question, Choices: []Choice{
			{Label: "A", Description: "速い", Instruction: "手順Aを適用", Recommended: true},
			{Label: "B", Description: "安い", Instruction: "手順Bを適用"},
		}})
		if err != nil {
			t.Fatal(err)
		}
		return r
	}
	a, b := create("画面"), create("API")
	keys := WaitRequest{Keys: []string{a.WaitKey, b.WaitKey}}
	wait := func(intent string) []Message {
		result, err := s.Wait(t.Context(), keys, 0)
		if err != nil || result.Intent != intent {
			t.Fatal(result, err)
		}
		return result.Messages
	}
	answer := func(q Review, intent, label, note string) Review {
		r, err := s.Answer(AnswerReview{ID: q.ID, CreatedAt: q.CreatedAt, Intent: intent, Answer: label, Reason: note})
		if err != nil {
			t.Fatal(err)
		}
		return r
	}
	if _, err := s.Answer(AnswerReview{ID: a.ID, Answer: "A"}); err == nil {
		t.Fatal("implicit execution")
	}
	answer(b, "execute", "B", "")
	wait("pending")
	pending := answer(a, "explain", "B", "理由は？")
	if pending.AnsweredAt != "" || pending.Answer != "" {
		t.Fatal("premature answer")
	}
	msg := wait("explain")
	if len(msg) != 1 || strings.Contains(msg[0].Text, "手順B") || !strings.Contains(msg[0].Text, "理由は？") {
		t.Fatal(msg)
	}
	wait("pending")
	answer(a, "execute", "A", "テストも実施")
	messages := wait("execute")
	if len(messages) != 2 || !strings.Contains(messages[0].Text, "手順Aを適用\n補足　テストも実施") || !strings.Contains(messages[1].Text, "手順Bを適用") {
		t.Fatal(messages)
	}
	if _, err := s.Wait(t.Context(), keys, 0); err == nil {
		t.Fatal("duplicate delivery")
	}
	history, err := s.List(ReviewFilter{ID: a.ID, State: "answered"})
	if err != nil || len(history.Reviews) != 1 {
		t.Fatal(history, err)
	}
	row := history.Reviews[0]
	if row.WaitKey != "" || len(row.Messages) != 2 || row.Messages[1] != messages[0] || row.Messages[0] != msg[0] {
		t.Fatal(row)
	}
}
