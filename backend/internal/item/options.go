package item

import (
	"context"
	"strconv"
	"strings"
)

type ParentQuery struct {
	Kind  string `json:"kind" jsonschema:"Kind of the child being edited (issue or project)"`
	ID    int64  `json:"id,omitempty" jsonschema:"Child ID to exclude along with its descendants"`
	Query string `json:"query"`
}

type OptionQuery struct {
	Scope string `json:"scope" jsonschema:"all, initiative, project, issue, review, issue_parent or project_parent"`
	ID    int64  `json:"id,omitempty" jsonschema:"Exclude this subtree when choosing a parent issue"`
	Query string `json:"query"`
}

type ItemOption struct {
	ArchivedAt string `json:"archived_at,omitempty"`
	ID         int64  `json:"id"`
	Kind       string `json:"kind"`
	Title      string `json:"title"`
}

func (s Service) Parents(ctx context.Context, q ParentQuery) ([]ItemOption, error) {
	if (q.Kind != "issue" && q.Kind != "project") || q.ID < 0 {
		return nil, ErrInvalid
	}
	return s.Options(ctx, OptionQuery{Scope: q.Kind + "_parent", ID: q.ID, Query: q.Query})
}

func (s Service) Options(ctx context.Context, q OptionQuery) ([]ItemOption, error) {
	switch q.Scope {
	case "all", "initiative", "project", "issue", "review", "issue_parent", "project_parent":
	default:
		return nil, ErrInvalid
	}
	if q.ID < 0 {
		return nil, ErrInvalid
	}
	q.Query = strings.TrimSpace(q.Query)
	if q.Query == "" {
		return []ItemOption{}, nil
	}
	id, _ := strconv.ParseInt(strings.TrimPrefix(q.Query, "#"), 10, 64)
	// Exclude the edited subtree even when an intermediate item is archived.
	rows, err := s.DB.QueryContext(ctx, `WITH RECURSIVE subtree(id) AS (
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
	results := []ItemOption{}
	for rows.Next() {
		var v ItemOption
		if err := rows.Scan(&v.ID, &v.Kind, &v.Title, &v.ArchivedAt); err != nil {
			return nil, err
		}
		results = append(results, v)
	}
	return results, rows.Err()
}
