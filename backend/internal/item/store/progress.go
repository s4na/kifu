package store

import (
	"context"

	"github.com/s4na/kifu/internal/item"
)

// Traverse archived issues too, since their children can still be active.
func (s Repository) DirectoryProgress(ctx context.Context) ([]item.IssueProgress, error) {
	rows, err := s.DB.QueryContext(ctx, `WITH RECURSIVE tree(project, initiative, id, archived, status) AS (
 SELECT p.id, p.parent_id, i.id, i.archived_at, i.status
 FROM items p JOIN items i ON i.parent_id=p.id
 WHERE p.kind='project' AND coalesce(p.archived_at,'')='' AND i.kind='issue'
 UNION ALL
 SELECT t.project, t.initiative, i.id, i.archived_at, i.status
 FROM tree t CROSS JOIN items i INDEXED BY items_parent_id ON i.parent_id=t.id
 WHERE i.kind='issue'
), projects AS (
 SELECT project, initiative, count(*) AS total, count(*) FILTER (WHERE status='done') AS done
 FROM tree WHERE coalesce(archived,'')='' GROUP BY project, initiative
)
SELECT project, total, done FROM projects
UNION ALL
SELECT initiative, sum(total), sum(done) FROM projects WHERE initiative>0 GROUP BY initiative`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var counts []item.IssueProgress
	for rows.Next() {
		var count item.IssueProgress
		if err := rows.Scan(&count.ID, &count.Total, &count.Done); err != nil {
			return nil, err
		}
		counts = append(counts, count)
	}
	return counts, rows.Err()
}
