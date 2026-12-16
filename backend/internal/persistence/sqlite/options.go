package sqlite

import (
	"context"
	"strconv"
	"strings"

	"github.com/s4na/kifu/internal/domain/item"
)

func (s DB) FindOptions(ctx context.Context, q item.OptionQuery) ([]item.ItemOption, error) {
	id, _ := strconv.ParseInt(strings.TrimPrefix(q.Query, "#"), 10, 64)
	// Exclude the edited subtree even when an intermediate item is archived.
	rows, err := s.db.QueryContext(ctx, `WITH RECURSIVE subtree(id) AS (
 SELECT ?1 WHERE ?1>0 AND ?2='issue_parent'
 UNION SELECT child.id FROM items child JOIN subtree ON child.parent_id=subtree.id
 )
 SELECT id,kind,title,coalesce(archived_at,'') FROM items
 WHERE CASE ?2
 WHEN 'project_parent' THEN kind='initiative'
 WHEN 'issue_parent' THEN kind IN ('project','issue')
 WHEN 'review' THEN kind='issue'
 WHEN 'all' THEN kind IN ('issue','initiative','project')
 ELSE kind=?2 END
 AND (?2='review' OR coalesce(archived_at,'')='')
 AND id NOT IN (SELECT id FROM subtree)
 AND (id=?3 OR instr(lower(title),lower(?4))>0)
 ORDER BY id=?3 DESC,title=?4 COLLATE NOCASE DESC,kind='project' DESC,id
 LIMIT 12`, q.ID, q.Scope, id, q.Query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	results := []item.ItemOption{}
	for rows.Next() {
		var v item.ItemOption
		if err := rows.Scan(&v.ID, &v.Kind, &v.Title, &v.ArchivedAt); err != nil {
			return nil, err
		}
		results = append(results, v)
	}
	return results, rows.Err()
}
