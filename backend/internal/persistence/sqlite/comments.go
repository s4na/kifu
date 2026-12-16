package sqlite

import (
	"database/sql"
	"errors"

	"github.com/s4na/kifu/internal/domain/activity"
	"github.com/s4na/kifu/internal/domain/comment"
)

func (s DB) ListComments(target comment.CommentTarget) (comment.CommentList, error) {
	result := comment.CommentList{Comments: []comment.Comment{}}
	rows, err := s.db.Query("SELECT id,item_id,coalesce(thread_id,0),body,created_at,author_id FROM comments WHERE item_id=? ORDER BY id", target.ItemID)
	if err != nil {
		return result, err
	}
	defer rows.Close()
	for rows.Next() {
		var c comment.Comment
		if err := rows.Scan(&c.ID, &c.ItemID, &c.ThreadID, &c.Body, &c.CreatedAt, &c.AuthorID); err != nil {
			return result, err
		}
		result.Comments = append(result.Comments, c)
	}
	return result, rows.Err()
}

func (s DB) InsertComment(c comment.Comment) (comment.Comment, error) {
	err := s.write(func(tx writer) error {
		var err error
		c.AuthorID = tx.actor
		c, err = insertComment(tx, c)
		if err != nil {
			return err
		}
		if err := tx.notifyComment(c); err != nil {
			return err
		}
		return tx.record(activity.Activity{ItemID: c.ItemID, Action: "comment", RelatedID: c.ID})
	})
	return c, err
}

// Check ownership and thread depth atomically with the insert.
func insertComment(db interface{ QueryRow(string, ...any) *sql.Row }, c comment.Comment) (comment.Comment, error) {
	err := db.QueryRow(`INSERT INTO comments(item_id,thread_id,body,created_at,author_id)
 SELECT id,nullif(?,0),?,?,? FROM items WHERE id=? AND kind IN ('initiative','project','issue')
 AND (?=0 OR EXISTS(SELECT 1 FROM comments WHERE id=? AND item_id=items.id AND thread_id IS NULL))
 RETURNING id`, c.ThreadID, c.Body, c.CreatedAt, c.AuthorID, c.ItemID, c.ThreadID, c.ThreadID).Scan(&c.ID)
	if errors.Is(err, sql.ErrNoRows) {
		return comment.Comment{}, errors.New("対象の項目またはスレッドが見つかりません")
	}
	return c, err
}
