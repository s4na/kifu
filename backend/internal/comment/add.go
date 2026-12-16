package comment

import (
	"database/sql"
	"errors"
	"strings"
	"time"

	"github.com/s4na/kifu/internal/activity"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

type NewComment struct {
	ItemID   int64  `json:"item_id" yaml:"item_id"`
	ThreadID int64  `json:"thread_id,omitempty" yaml:"thread_id" jsonschema:"Root comment ID on this item. Omit to start a thread."`
	Body     string `json:"body"`
}

func (s Service) Add(input NewComment) (Comment, error) {
	c, err := prepare(input, time.Now())
	if err != nil {
		return Comment{}, err
	}
	err = s.DB.Write(func(tx sqlite.Tx) error {
		var err error
		c.AuthorID = tx.Actor
		c, err = insertComment(tx.Tx, c)
		if err != nil {
			return err
		}
		if err := s.notifyComment(tx, c); err != nil {
			return err
		}
		return activity.Record(tx, activity.Activity{ItemID: c.ItemID, Action: "comment", RelatedID: c.ID})
	})
	return c, err
}

// Import validates a demo record inside the caller's transaction.
// The demo loader builds the activity history after importing all records.
func Import(tx *sql.Tx, input NewComment, at time.Time) (Comment, error) {
	record, err := prepare(input, at)
	if err != nil {
		return Comment{}, err
	}
	return insertComment(tx, record)
}

func prepare(input NewComment, now time.Time) (Comment, error) {
	c := Comment{ItemID: input.ItemID, ThreadID: input.ThreadID, Body: strings.TrimSpace(input.Body), CreatedAt: now.UTC().Format(time.RFC3339Nano)}
	if c.Body == "" {
		return Comment{}, errors.New("コメントを入力してください")
	}
	return c, nil
}

// Check ownership and thread depth atomically with the insert.
func insertComment(db *sql.Tx, c Comment) (Comment, error) {
	err := db.QueryRow(`INSERT INTO comments(item_id,thread_id,body,created_at,author_id)
 SELECT id,nullif(?,0),?,?,? FROM items WHERE id=? AND kind IN ('initiative','project','issue')
 AND (?=0 OR EXISTS(SELECT 1 FROM comments WHERE id=? AND item_id=items.id AND thread_id IS NULL))
 RETURNING id`, c.ThreadID, c.Body, c.CreatedAt, c.AuthorID, c.ItemID, c.ThreadID, c.ThreadID).Scan(&c.ID)
	if errors.Is(err, sql.ErrNoRows) {
		return Comment{}, errors.New("対象の項目またはスレッドが見つかりません")
	}
	return c, err
}
