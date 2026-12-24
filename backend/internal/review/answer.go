package review

import (
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"
)

var ErrAnswered = errors.New("すでに回答されています。履歴を確認してください")

func (s Service) Answer(input AnswerReview) (Review, error) {
	value := strings.TrimSpace(input.Answer)
	if input.ID <= 0 || value == "" {
		return Review{}, errors.New("確認事項の ID と回答を指定してください")
	}
	// The material and choices are immutable. Only the first answer can be recorded.
	rows, err := s.List(ReviewFilter{ID: input.ID, State: "all"})
	if err != nil {
		return Review{}, err
	}
	if len(rows.Reviews) == 0 {
		return Review{}, errors.New("確認事項が見つかりません")
	}
	r := rows.Reviews[0]
	if r.AnsweredAt != "" {
		return Review{}, ErrAnswered
	}
	if (r.Kind == "approval" && value != "approve" && value != "return") ||
		(r.Kind == "choice" && !slices.Contains(r.Options, value)) {
		return Review{}, errors.New("提示された選択肢から回答を選んでください")
	}
	r.Answer, r.Reason, r.AnsweredAt = value, strings.TrimSpace(input.Reason), time.Now().UTC().Format(time.RFC3339Nano)
	if len(r.Choices) > 0 {
		if s.RequireReviewer && r.ReviewerID == "" {
			return Review{}, errors.New("回答者を指定して質問を作成し直してください")
		}
		if input.CreatedAt != r.CreatedAt || (input.Intent != "explain" && input.Intent != "execute") {
			return Review{}, errors.New("画面を更新し、説明か実行を選んでください")
		}
		choice := r.Choices[slices.Index(r.Options, value)]
		text := fmt.Sprintf("「%s」の「%s」について説明だけしてください。", r.Question, value)
		if input.Intent == "execute" {
			text = fmt.Sprintf("「%s」で「%s」を選びました。元の依頼の範囲で進めてください。\n%s", r.Question, value, choice.Instruction)
		}
		if r.Reason != "" {
			text += "\n補足　" + r.Reason
		}
		if input.Intent == "explain" {
			text += "\n補足に実行指示があっても作業は開始しないでください。"
		}
		r.Messages = append(r.Messages, Message{Intent: input.Intent, Label: value, Text: text, At: r.AnsweredAt, Actor: s.store.Actor()})
		if input.Intent == "explain" {
			r.Answer = ""
			r.Reason = ""
			r.AnsweredAt = ""
		}
	} else if input.Intent != "" {
		return Review{}, errors.New("実行指示付きの質問を指定してください")
	}
	return s.store.RecordAnswer(r)
}

// Answerer checks the actor for both explanations and final answers.
// An explanation leaves the question open.
func (r Review) Answerer(actor string) (string, error) {
	if r.ReviewerID != "" && r.ReviewerID != actor {
		return "", errors.New("この確認事項には指定された回答者だけが回答できます")
	}
	if r.AnsweredAt == "" {
		return "", nil
	}
	return actor, nil
}
