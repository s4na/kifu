package review

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/s4na/kifu/internal/activity"
	"github.com/s4na/kifu/internal/notification"
	"github.com/s4na/kifu/internal/persistence/sqlite"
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
		r.Messages = append(r.Messages, Message{Intent: input.Intent, Label: value, Text: text, At: r.AnsweredAt, Actor: s.DB.Actor})
		if input.Intent == "explain" {
			r.Answer = ""
			r.Reason = ""
			r.AnsweredAt = ""
		}
	} else if input.Intent != "" {
		return Review{}, errors.New("実行指示付きの質問を指定してください")
	}
	return s.recordAnswer(r)
}

func (s Service) recordAnswer(r Review) (Review, error) {
	err := s.DB.Write(func(tx sqlite.Tx) error {
		if r.ReviewerID != "" && r.ReviewerID != tx.Actor {
			return errors.New("この確認事項には指定された回答者だけが回答できます")
		}
		r.AnswererID = tx.Actor
		messages, err := json.Marshal(r.Messages)
		if err != nil {
			return err
		}
		if r.AnsweredAt == "" {
			r.AnswererID = ""
		}
		err = tx.QueryRow(`UPDATE reviews SET answer=?,reason=?,answered_at=nullif(?,''),answerer_id=?,messages=?
 WHERE id=? AND created_at=? AND coalesce(json_array_length(messages),0)=? AND answered_at IS NULL AND (reviewer_id='' OR reviewer_id=?) RETURNING issue_id,requester_id`,
			r.Answer, r.Reason, r.AnsweredAt, r.AnswererID, string(messages), r.ID, r.CreatedAt, max(0, len(r.Messages)-1), tx.Actor).Scan(&r.IssueID, &r.RequesterID)
		if errors.Is(err, sql.ErrNoRows) {
			return ErrAnswered
		}
		if err != nil {
			return err
		}
		if r.AnsweredAt == "" {
			return nil
		}
		if err := notification.Send(tx, "answer", r.IssueID, r.ID, r.RequesterID); err != nil {
			return err
		}
		return activity.Record(tx, activity.Activity{ItemID: r.IssueID, Action: "answer", RelatedID: r.ID})
	})
	if err != nil {
		return Review{}, err
	}
	return r, nil
}
