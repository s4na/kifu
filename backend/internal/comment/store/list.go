package store

import "github.com/s4na/kifu/internal/comment"

func (s Repository) List(target comment.CommentTarget) (comment.CommentList, error) {
	result := comment.CommentList{Comments: []comment.Comment{}}
	rows, err := s.DB.Query("SELECT id,item_id,coalesce(thread_id,0),body,created_at,author_id FROM comments WHERE item_id=? ORDER BY id", target.ItemID)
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
