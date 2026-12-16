package review

import (
	"cmp"
	"database/sql"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"time"

	"github.com/s4na/kifu/internal/activity"
	"github.com/s4na/kifu/internal/notification"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

func (s Service) Create(input NewReview) (Review, error) {
	r, err := prepare(input, time.Now(), s.Platforms)
	if err != nil {
		return Review{}, err
	}
	err = s.DB.Write(func(tx sqlite.Tx) error {
		var err error
		if r.ReviewerID != "" && !s.Directory.CanReview(r.ReviewerID) {
			return errors.New("回答者にはログインIDと紐づいたメンバーを指定してください")
		}
		r.RequesterID = tx.Actor
		r, err = insertReview(tx.Tx, r)
		if err != nil {
			return err
		}
		if err := notification.Send(tx, "review", r.IssueID, r.ID, r.ReviewerID); err != nil {
			return err
		}
		return activity.Record(tx, activity.Activity{ItemID: r.IssueID, Action: "review", RelatedID: r.ID})
	})
	return r, err
}

// Import validates a demo record inside the caller's transaction.
// The demo loader builds the activity history after importing all records.
func Import(tx *sql.Tx, input NewReview, at time.Time) (Review, error) {
	record, err := prepare(input, at, nil)
	if err != nil {
		return Review{}, err
	}
	return insertReview(tx, record)
}

func prepare(in NewReview, now time.Time, ps Platforms) (Review, error) {
	if err := in.normalizeSource(ps); err != nil {
		return Review{}, err
	}
	in.Question = strings.TrimSpace(in.Question)
	in.Kind = cmp.Or(in.Kind, "approval")
	in.Format = cmp.Or(in.Format, "text")
	if in.IssueID <= 0 || in.PreviousID < 0 || in.Question == "" {
		return Review{}, errors.New("対象のイシューと質問を指定してください")
	}
	if in.Format != "text" && in.Format != "html" {
		return Review{}, errors.New("資料の形式は text または html を指定してください")
	}
	switch in.Kind {
	case "approval", "text":
		if len(in.Options) > 0 {
			return Review{}, errors.New("選択肢は選択式でのみ指定できます")
		}
	case "choice":
		if len(in.Options) < 2 {
			return Review{}, errors.New("選択肢を2件以上入力してください")
		}
		seen := make(map[string]bool, len(in.Options))
		in.Options = slices.Clone(in.Options)
		for i, option := range in.Options {
			option = strings.TrimSpace(option)
			if option == "" || seen[option] || strings.ContainsAny(option, "\r\n") {
				return Review{}, errors.New("選択肢は重複しないように1行に1件ずつ入力してください")
			}
			in.Options[i] = option
			seen[option] = true
		}
	default:
		return Review{}, errors.New("回答方法は approval、choice、text のいずれかを指定してください")
	}
	return Review{NewReview: in, CreatedAt: now.UTC().Format(time.RFC3339Nano)}, nil
}

func insertReview(db *sql.Tx, r Review) (Review, error) {
	options, err := json.Marshal(r.Options)
	if err != nil {
		return Review{}, err
	}
	err = db.QueryRow(`INSERT INTO reviews(issue_id,previous_id,platform,path,question,body,format,kind,options,created_at,requester_id,reviewer_id)
 SELECT id,nullif(?,0),?,?,?,?,?,?,?,?,?,? FROM items WHERE id=? AND kind='issue'
 AND (?=0 OR EXISTS(SELECT 1 FROM reviews WHERE id=? AND issue_id=items.id AND answered_at IS NOT NULL))
 ON CONFLICT(previous_id) DO NOTHING RETURNING id`, r.PreviousID, r.Platform, r.Path, r.Question, r.Body, r.Format, r.Kind, string(options), r.CreatedAt, r.RequesterID, r.ReviewerID, r.IssueID, r.PreviousID, r.PreviousID).Scan(&r.ID)
	if errors.Is(err, sql.ErrNoRows) {
		return Review{}, errors.New("対象のイシューが見つからないか、指定した確認事項には再依頼できません")
	}
	return r, err
}
