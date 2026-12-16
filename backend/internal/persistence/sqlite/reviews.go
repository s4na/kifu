package sqlite

import (
	"database/sql"
	"encoding/json"
	"errors"

	"github.com/s4na/kifu/internal/domain/activity"
	"github.com/s4na/kifu/internal/domain/review"
)

func (s DB) ListReviews(f review.Search) (review.ReviewList, error) {
	result := review.ReviewList{Reviews: []review.Review{}}
	query := `SELECT id,issue_id,coalesce(previous_id,0),platform,path,question,body,format,kind,options,
 created_at,answer,reason,coalesce(answered_at,''),coalesce((SELECT child.id FROM reviews child WHERE child.previous_id=reviews.id),0) FROM reviews WHERE 1=1`
	var args []any
	if f.ID != 0 {
		query += " AND id=?"
		args = append(args, f.ID)
	}
	if f.IssueID != 0 {
		query += " AND issue_id=?"
		args = append(args, f.IssueID)
	}
	if f.Platform != "" {
		query += " AND platform=?"
		args = append(args, f.Platform)
	}
	if f.Path != "" {
		query += " AND (lower(path)=lower(?) OR instr(lower(path),lower(?)||'/')=1)"
		args = append(args, f.Path, f.Path)
	}
	if f.Answered != "" {
		query += " AND substr(answered_at,1,7)=?"
		args = append(args, f.Answered)
	}
	for _, term := range f.Terms {
		query += ` AND instr(lower(question||char(10)||body||char(10)||answer||char(10)||reason||
 char(10)||platform||char(10)||path||char(10)||
 CASE WHEN kind='approval' AND answer='approve' THEN '承認'
 WHEN kind='approval' AND answer='return' THEN '差し戻し' ELSE '' END),lower(?))>0`
		args = append(args, term)
	}
	switch f.State {
	case "pending":
		query += " AND answered_at IS NULL ORDER BY id"
	case "answered":
		query += " AND answered_at IS NOT NULL ORDER BY answered_at DESC,id DESC"
	default:
		query += " ORDER BY id DESC"
	}
	rows, err := s.db.Query(query, args...)
	if err != nil {
		return result, err
	}
	defer rows.Close()
	for rows.Next() {
		var r review.Review
		var options []byte
		if err := rows.Scan(&r.ID, &r.IssueID, &r.PreviousID, &r.Platform, &r.Path, &r.Question, &r.Body, &r.Format, &r.Kind, &options, &r.CreatedAt, &r.Answer, &r.Reason, &r.AnsweredAt, &r.NextID); err != nil {
			return result, err
		}
		if err := json.Unmarshal(options, &r.Options); err != nil {
			return result, err
		}
		result.Reviews = append(result.Reviews, r)
	}
	return result, rows.Err()
}

func (s DB) InsertReview(r review.Review) (review.Review, error) {
	err := s.write(func(tx writer) error {
		var err error
		r, err = insertReview(tx, r)
		if err != nil {
			return err
		}
		return tx.record(activity.Activity{ItemID: r.IssueID, Action: "review", RelatedID: r.ID})
	})
	return r, err
}

func insertReview(db interface{ QueryRow(string, ...any) *sql.Row }, r review.Review) (review.Review, error) {
	options, err := json.Marshal(r.Options)
	if err != nil {
		return review.Review{}, err
	}
	err = db.QueryRow(`INSERT INTO reviews(issue_id,previous_id,platform,path,question,body,format,kind,options,created_at)
 SELECT id,nullif(?,0),?,?,?,?,?,?,?,? FROM items WHERE id=? AND kind='issue'
 AND (?=0 OR EXISTS(SELECT 1 FROM reviews WHERE id=? AND issue_id=items.id AND answered_at IS NOT NULL))
 ON CONFLICT(previous_id) DO NOTHING RETURNING id`, r.PreviousID, r.Platform, r.Path, r.Question, r.Body, r.Format, r.Kind, string(options), r.CreatedAt, r.IssueID, r.PreviousID, r.PreviousID).Scan(&r.ID)
	if errors.Is(err, sql.ErrNoRows) {
		return review.Review{}, errors.New("対象のイシューが見つからないか、指定した確認事項には再依頼できません")
	}
	return r, err
}

func (s DB) RecordAnswer(r review.Review) error {
	return s.write(func(tx writer) error {
		var id int64
		err := tx.QueryRow(`UPDATE reviews SET answer=?,reason=?,answered_at=?
 WHERE id=? AND answered_at IS NULL RETURNING id`, r.Answer, r.Reason, r.AnsweredAt, r.ID).Scan(&id)
		if errors.Is(err, sql.ErrNoRows) {
			return review.ErrAnswered
		}
		if err != nil {
			return err
		}
		return tx.record(activity.Activity{ItemID: r.IssueID, Action: "answer", RelatedID: id})
	})
}

// Keep large HTML documents out of the workspace's badge refresh.
func (s DB) PendingCounts() ([]review.PendingCount, error) {
	rows, err := s.db.Query("SELECT issue_id,count(*) FROM reviews WHERE answered_at IS NULL GROUP BY issue_id")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	counts := []review.PendingCount{}
	for rows.Next() {
		var c review.PendingCount
		if err := rows.Scan(&c.IssueID, &c.Count); err != nil {
			return nil, err
		}
		counts = append(counts, c)
	}
	return counts, rows.Err()
}
