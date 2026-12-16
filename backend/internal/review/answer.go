package review

import (
	"database/sql"
	"errors"
	"slices"
	"strings"
	"time"

	"github.com/s4na/kifu/internal/activity"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

var ErrAnswered = errors.New("すでに回答されています。履歴を確認してください")

type AnswerReview struct {
	ID     int64  `json:"id"`
	Answer string `json:"answer" jsonschema:"approve or return for approval, exact option for choice, otherwise free text."`
	Reason string `json:"reason,omitempty"`
}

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
	if err := s.recordAnswer(r); err != nil {
		return Review{}, err
	}
	return r, nil
}

func (s Service) recordAnswer(r Review) error {
	return s.DB.Write(func(tx sqlite.Tx) error {
		var id int64
		err := tx.QueryRow(`UPDATE reviews SET answer=?,reason=?,answered_at=?
 WHERE id=? AND answered_at IS NULL RETURNING id`, r.Answer, r.Reason, r.AnsweredAt, r.ID).Scan(&id)
		if errors.Is(err, sql.ErrNoRows) {
			return ErrAnswered
		}
		if err != nil {
			return err
		}
		return activity.Record(tx, activity.Activity{ItemID: r.IssueID, Action: "answer", RelatedID: id})
	})
}
