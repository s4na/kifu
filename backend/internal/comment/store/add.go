package store

import (
	"database/sql"
	"errors"
	"time"

	"github.com/s4na/kifu/internal/activity"
	activitystore "github.com/s4na/kifu/internal/activity/store"
	"github.com/s4na/kifu/internal/comment"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

func (s Repository) Insert(c comment.Comment, recipients map[string]bool) (comment.Comment, error) {
	err := s.DB.Write(func(tx sqlite.Tx) error {
		var err error
		c.AuthorID = tx.Actor
		c, err = insertComment(tx.Tx, c)
		if err != nil {
			return err
		}
		if err := s.notifyComment(tx, c, recipients); err != nil {
			return err
		}
		return activitystore.Record(tx, activity.Activity{ItemID: c.ItemID, Action: "comment", RelatedID: c.ID})
	})
	return c, err
}

// Import validates a demo record inside the caller's transaction.
// The demo loader builds the activity history after importing all records.
func Import(tx *sql.Tx, input comment.NewComment, at time.Time) (comment.Comment, error) {
	record, err := comment.Prepare(input, at)
	if err != nil {
		return comment.Comment{}, err
	}
	return insertComment(tx, record)
}

// Check ownership and thread depth atomically with the insert.
func insertComment(db *sql.Tx, c comment.Comment) (comment.Comment, error) {
	err := db.QueryRow(`INSERT INTO comments(item_id,thread_id,body,created_at,author_id)
 SELECT id,nullif(?,0),?,?,? FROM items WHERE id=? AND kind IN ('initiative','project','issue')
 AND (?=0 OR EXISTS(SELECT 1 FROM comments WHERE id=? AND item_id=items.id AND thread_id IS NULL))
 RETURNING id`, c.ThreadID, c.Body, c.CreatedAt, c.AuthorID, c.ItemID, c.ThreadID, c.ThreadID).Scan(&c.ID)
	if errors.Is(err, sql.ErrNoRows) {
		return comment.Comment{}, errors.New("対象の項目またはスレッドが見つかりません")
	}
	return c, err
}
