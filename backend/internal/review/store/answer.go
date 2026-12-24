package store

import (
	"database/sql"
	"encoding/json"
	"errors"

	"github.com/s4na/kifu/internal/activity"
	activitystore "github.com/s4na/kifu/internal/activity/store"
	notificationstore "github.com/s4na/kifu/internal/notification/store"
	"github.com/s4na/kifu/internal/persistence/sqlite"
	"github.com/s4na/kifu/internal/review"
)

func (s Repository) RecordAnswer(r review.Review) (review.Review, error) {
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
			return review.ErrAnswered
		}
		if err != nil {
			return err
		}
		if r.AnsweredAt == "" {
			return nil
		}
		if err := notificationstore.Send(tx, "answer", r.IssueID, r.ID, r.RequesterID); err != nil {
			return err
		}
		return activitystore.Record(tx, activity.Activity{ItemID: r.IssueID, Action: "answer", RelatedID: r.ID})
	})
	if err != nil {
		return review.Review{}, err
	}
	return r, nil
}
