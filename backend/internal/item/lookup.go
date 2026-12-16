package item

import (
	"context"
	"encoding/json"
)

// Lookup resolves references outside the current page without transferring issue bodies.
type Lookup struct {
	IDs   []int64 `json:"ids,omitempty"`
	Title string  `json:"title,omitempty"`
}

func (s Service) Lookup(ctx context.Context, q Lookup) ([]ItemOption, error) {
	if (len(q.IDs) == 0) == (q.Title == "") || len(q.IDs) > 500 {
		return nil, ErrInvalid
	}
	// Two exact matches are enough to reject an ambiguous voice command.
	where, arg := "title=? LIMIT 2", q.Title
	if len(q.IDs) > 0 {
		ids, err := json.Marshal(q.IDs)
		if err != nil {
			return nil, err
		}
		where, arg = "id IN (SELECT value FROM json_each(?))", string(ids)
	}
	rows, err := s.DB.QueryContext(ctx, "SELECT id,kind,title,coalesce(archived_at,'') FROM items WHERE "+where, arg)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []ItemOption{}
	for rows.Next() {
		var v ItemOption
		if err := rows.Scan(&v.ID, &v.Kind, &v.Title, &v.ArchivedAt); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}
