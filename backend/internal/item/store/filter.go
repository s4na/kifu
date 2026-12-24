package store

import (
	"encoding/json"
	"strings"

	"github.com/s4na/kifu/internal/item"
	"github.com/s4na/kifu/internal/view"
)

//declscope:shared // Listing and filtering share the query representation.
type listQuery struct {
	ID             int64
	Kind           string
	Summary        bool
	HasReleaseDate bool
	view.Query
}

//declscope:shared // Item queries share search predicate construction.
func search(f item.Filter) listQuery {
	return listQuery{ID: f.ID, Kind: f.Kind, Query: view.Parse(f.Query)}
}

//declscope:shared // View queries share filter translation.
func viewSearch(mode, query string) listQuery {
	return listQuery{Kind: "issue", Query: view.Parse(query), HasReleaseDate: mode == "schedule"}
}

// Narrow the rows before loading bodies, tags and Todo lists.
//
//declscope:shared // List and count queries must apply matching predicates.
func (s Repository) predicates(q listQuery) (string, []any) {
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
		if status == "open" {
			add("status<>?", "done")
			continue
		}
		add("status=?", status)
	}
	if len(q.MemberOf)+len(q.Assignees) != 0 {
		clauses = append(clauses, "kind='issue'")
	}
	for _, user := range q.Assignees {
		if user == "me" {
			user = s.DB.Actor
		}
		if user == "" {
			return " WHERE 0", nil
		}
		add("EXISTS (SELECT 1 FROM json_each(assignments) WHERE json_extract(value,'$.user')=?)", user)
	}
	for _, id := range q.MemberOf {
		if len(s.Members[id]) == 0 {
			return " WHERE 0", nil
		}
		users, _ := json.Marshal(s.Members[id])
		add("EXISTS (SELECT 1 FROM json_each(assignments) WHERE json_extract(value,'$.user') IN (SELECT value FROM json_each(?)))", string(users))
	}
	for _, due := range q.DueDates {
		add("due=?", due)
	}
	for _, tag := range q.Tags {
		add("id IN (SELECT issue_id FROM issue_tags WHERE tag=?)", tag)
	}
	// A subissue inherits its root issue's project, even when its parent
	// is hidden by another filter.
	if q.WithoutProject {
		clauses = append(clauses, `id IN (WITH RECURSIVE unassigned(id) AS (
 SELECT id FROM items WHERE kind='issue' AND parent_id=0
 UNION ALL SELECT child.id FROM items child JOIN unassigned u ON child.parent_id=u.id WHERE child.kind='issue'
 ) SELECT id FROM unassigned)`)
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
