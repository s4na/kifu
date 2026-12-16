package item

import (
	"strings"

	"github.com/s4na/kifu/internal/view"
)

type listQuery struct {
	ID             int64
	Kind           string
	Summary        bool
	HasReleaseDate bool
	view.Query
}

func search(f Filter) listQuery {
	return listQuery{ID: f.ID, Kind: f.Kind, Query: view.Parse(f.Query)}
}

func viewSearch(mode, query string) listQuery {
	return listQuery{Kind: "issue", Query: view.Parse(query), HasReleaseDate: mode == "schedule"}
}

// Narrow the rows before loading bodies, tags and Todo lists.
func predicates(q listQuery) (string, []any) {
	var clauses []string
	var args []any
	add := func(sql string, arg any) { clauses = append(clauses, sql); args = append(args, arg) }
	if q.ID != 0 {
		add("id=?", q.ID)
	}
	if q.Kind != "" {
		add("kind=?", q.Kind)
	}
	if q.HasReleaseDate {
		clauses = append(clauses, "release_date != ''")
	}
	switch q.Archived {
	case "false":
		clauses = append(clauses, "coalesce(archived_at,'')=''")
	case "true":
		clauses = append(clauses, "coalesce(archived_at,'')!=''")
	case "all":
	default:
		clauses = append(clauses, "0")
	}
	if q.Invalid {
		return " WHERE 0", nil
	}
	for _, status := range q.Statuses {
		add("status=?", status)
	}
	for _, due := range q.DueDates {
		add("due=?", due)
	}
	for _, tag := range q.Tags {
		add("id IN (SELECT issue_id FROM issue_tags WHERE tag=?)", tag)
	}
	for _, id := range q.Under {
		add(`id IN (WITH RECURSIVE descendants(id) AS (
 SELECT id FROM items WHERE parent_id=?
 UNION SELECT child.id FROM items child JOIN descendants d ON child.parent_id=d.id
 ) SELECT id FROM descendants)`, id)
	}
	if len(clauses) == 0 {
		return "", nil
	}
	return " WHERE " + strings.Join(clauses, " AND "), args
}
