package store

import (
	"database/sql"
	"errors"
	"strings"
	"time"
)

type CommentTarget struct {
	ItemID int64 `json:"item_id"`
}

type NewComment struct {
	ItemID   int64  `json:"item_id" yaml:"item_id"`
	ThreadID int64  `json:"thread_id,omitempty" yaml:"thread_id" jsonschema:"Root comment ID on this item. Omit to start a thread."`
	Body     string `json:"body"`
}

type Comment struct {
	ID        int64  `json:"id"`
	ItemID    int64  `json:"item_id"`
	ThreadID  int64  `json:"thread_id,omitempty"`
	Body      string `json:"body"`
	CreatedAt string `json:"created_at"`
}

type CommentList struct {
	Comments []Comment `json:"comments"`
}

func (s Comments) List(target CommentTarget) (CommentList, error) {
	result := CommentList{Comments: []Comment{}}
	rows, err := s.db.Query("SELECT id,item_id,coalesce(thread_id,0),body,created_at FROM comments WHERE item_id=? ORDER BY id", target.ItemID)
	if err != nil {
		return result, err
	}
	defer rows.Close()
	for rows.Next() {
		var c Comment
		if err := rows.Scan(&c.ID, &c.ItemID, &c.ThreadID, &c.Body, &c.CreatedAt); err != nil {
			return result, err
		}
		result.Comments = append(result.Comments, c)
	}
	return result, rows.Err()
}

func (s Comments) Add(input NewComment) (Comment, error) {
	return insertComment(s.db, input, time.Now())
}

// A single conditional insert validates both ownership and thread depth.
func insertComment(db interface{ QueryRow(string, ...any) *sql.Row }, input NewComment, now time.Time) (Comment, error) {
	c := Comment{ItemID: input.ItemID, ThreadID: input.ThreadID, Body: strings.TrimSpace(input.Body), CreatedAt: now.UTC().Format(time.RFC3339Nano)}
	if c.Body == "" {
		return Comment{}, errors.New("コメントを入力してください")
	}
	err := db.QueryRow(`INSERT INTO comments(item_id,thread_id,body,created_at)
 SELECT id,nullif(?,0),?,? FROM items WHERE id=? AND kind IN ('initiative','project','issue')
 AND (?=0 OR EXISTS(SELECT 1 FROM comments WHERE id=? AND item_id=items.id AND thread_id IS NULL))
 RETURNING id`, c.ThreadID, c.Body, c.CreatedAt, c.ItemID, c.ThreadID, c.ThreadID).Scan(&c.ID)
	if errors.Is(err, sql.ErrNoRows) {
		return Comment{}, errors.New("対象の項目またはスレッドが見つかりません")
	}
	return c, err
}
