package review

import (
	"database/sql"
	"errors"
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
	return s.recordAnswer(r)
}

func (s Service) recordAnswer(r Review) (Review, error) {
	err := s.DB.Write(func(tx sqlite.Tx) error {
		if r.ReviewerID != "" && r.ReviewerID != tx.Actor {
			return errors.New("この確認事項には指定された回答者だけが回答できます")
		}
		r.AnswererID = tx.Actor
		err := tx.QueryRow(`UPDATE reviews SET answer=?,reason=?,answered_at=?,answerer_id=?
 WHERE id=? AND answered_at IS NULL AND (reviewer_id='' OR reviewer_id=?) RETURNING issue_id,requester_id`,
			r.Answer, r.Reason, r.AnsweredAt, tx.Actor, r.ID, tx.Actor).Scan(&r.IssueID, &r.RequesterID)
		if errors.Is(err, sql.ErrNoRows) {
			return ErrAnswered
		}
		if err != nil {
			return err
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
