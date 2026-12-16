package sqlite

import (
	"context"
	"strconv"
	"strings"

	"github.com/s4na/kifu/internal/domain/item"
)

func (s DB) FindParents(ctx context.Context, q item.ParentQuery) ([]item.ParentOption, error) {
	id, _ := strconv.ParseInt(strings.TrimPrefix(q.Query, "#"), 10, 64)
	// Exclude the edited subtree even when an intermediate item is archived.
	rows, err := s.db.QueryContext(ctx, `WITH RECURSIVE subtree(id) AS (
 SELECT ?1 WHERE ?1>0 AND ?2='issue'
 UNION SELECT child.id FROM items child JOIN subtree ON child.parent_id=subtree.id
 )
 SELECT id,kind,title FROM items
 WHERE ((?2='project' AND kind='initiative') OR (?2='issue' AND kind IN ('project','issue')))
 AND coalesce(archived_at,'')='' AND id NOT IN (SELECT id FROM subtree)
 AND (id=?3 OR instr(lower(title),lower(?4))>0)
 ORDER BY id=?3 DESC,title=?4 COLLATE NOCASE DESC,kind='project' DESC,id
 LIMIT 12`, q.ID, q.Kind, id, q.Query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	results := []item.ParentOption{}
	for rows.Next() {
		var v item.ParentOption
		if err := rows.Scan(&v.ID, &v.Kind, &v.Title); err != nil {
			return nil, err
		}
		results = append(results, v)
	}
	return results, rows.Err()
}
