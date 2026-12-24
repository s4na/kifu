package store

import (
	"context"
	"encoding/json"

	"github.com/s4na/kifu/internal/item"
)

func (s Repository) Lookup(ctx context.Context, q item.Lookup) ([]item.ItemOption, error) {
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
	out := []item.ItemOption{}
	for rows.Next() {
		var v item.ItemOption
		if err := rows.Scan(&v.ID, &v.Kind, &v.Title, &v.ArchivedAt); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}
