package store

import (
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"errors"
	"time"

	"github.com/s4na/kifu/internal/activity"
	activitystore "github.com/s4na/kifu/internal/activity/store"
	notificationstore "github.com/s4na/kifu/internal/notification/store"
	"github.com/s4na/kifu/internal/persistence/sqlite"
	"github.com/s4na/kifu/internal/review"
)

func (s Repository) Insert(r review.Review) (review.Review, error) {
	err := s.DB.Write(func(tx sqlite.Tx) error {
		var err error
		r.RequesterID = tx.Actor
		r, err = insertReview(tx.Tx, r)
		if err != nil {
			return err
		}
		if err := notificationstore.Send(tx, "review", r.IssueID, r.ID, r.ReviewerID); err != nil {
			return err
		}
		return activitystore.Record(tx, activity.Activity{ItemID: r.IssueID, Action: "review", RelatedID: r.ID})
	})
	return r, err
}

// Import validates a demo record inside the caller's transaction.
// The demo loader builds the activity history after importing all records.
func Import(tx *sql.Tx, input review.NewReview, at time.Time) (review.Review, error) {
	record, err := review.Prepare(input, at, nil)
	if err != nil {
		return review.Review{}, err
	}
	return insertReview(tx, record)
}

func insertReview(db *sql.Tx, r review.Review) (review.Review, error) {
	options, err := json.Marshal(r.Options)
	if err != nil {
		return review.Review{}, err
	}
	choices, err := json.Marshal(r.Choices)
	if err != nil {
		return review.Review{}, err
	}
	if len(r.Choices) > 0 {
		r.WaitKey = rand.Text()
		r.Guidance = "同じスレッドで wait_reviews または kifu review wait に wait_key を渡してください。explain は説明だけを返して再び待ち、execute は元の依頼の範囲で実行してください。"
	}
	err = db.QueryRow(`INSERT INTO reviews(issue_id,previous_id,platform,path,question,body,format,kind,options,created_at,requester_id,reviewer_id,choices,wait_key)
 SELECT id,nullif(?,0),?,?,?,?,?,?,?,?,?,?,?,nullif(?,'') FROM items WHERE id=? AND kind='issue'
 AND (?=0 OR EXISTS(SELECT 1 FROM reviews WHERE id=? AND issue_id=items.id AND answered_at IS NOT NULL))
 ON CONFLICT(previous_id) DO NOTHING RETURNING id`, r.PreviousID, r.Platform, r.Path, r.Question, r.Body, r.Format, r.Kind, string(options), r.CreatedAt, r.RequesterID, r.ReviewerID, string(choices), r.WaitKey, r.IssueID, r.PreviousID, r.PreviousID).Scan(&r.ID)
	if errors.Is(err, sql.ErrNoRows) {
		return review.Review{}, errors.New("対象のイシューが見つからないか、指定した確認事項には再依頼できません")
	}
	return r, err
}
