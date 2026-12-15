package store

import (
	"encoding/json"
	"strings"

	"github.com/s4na/kifu/internal/item"
)

func (s Items) List(f item.Filter) ([]item.Item, error) {
	rows, err := s.db.Query(`SELECT body,todos,coalesce(board_order,0),id,kind,title,parent_id,status,due,mode,query,coalesce(archived_at,''),
 coalesce(created_at,''),coalesce(completed_at,''),
 coalesce((SELECT group_concat(tag,' ') FROM issue_tags WHERE issue_id=items.id),'') FROM items ORDER BY id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var all []item.Item
	parents := map[int64]int64{}
	for rows.Next() {
		var i item.Item
		var tags, todos string
		if err := rows.Scan(&i.Body, &todos, &i.BoardOrder, &i.ID, &i.Kind, &i.Title, &i.Parent, &i.Status, &i.Due, &i.Mode, &i.Query, &i.Archived, &i.CreatedAt, &i.CompletedAt, &tags); err != nil {
			return nil, err
		}
		if err := json.Unmarshal([]byte(todos), &i.Todos); err != nil {
			return nil, err
		}
		i.Tags = strings.Fields(tags)
		parents[i.ID] = i.Parent
		all = append(all, i)
	}
	out := []item.Item{}
	for _, i := range all {
		if (f.Kind == "" || i.Kind == f.Kind) && (f.ID == 0 || i.ID == f.ID) && item.Matches(i, parents, f.Query) {
			out = append(out, i)
		}
	}
	return out, rows.Err()
}
