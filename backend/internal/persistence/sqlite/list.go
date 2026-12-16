package sqlite

import (
	"database/sql"
	"encoding/json"
	"strings"

	"github.com/s4na/kifu/internal/domain/item"
)

func (s DB) ListItems(q item.Search) ([]item.Item, error) {
	where, args := s.predicates(q)
	details := "body,related_urls"
	if q.Summary {
		// Keep the scan order without reading either detail column.
		details = "'',''"
	}
	rows, err := s.db.Query("SELECT "+details+","+summaryColumns+" FROM items"+where+" ORDER BY id", args...)
	if err != nil {
		return nil, err
	}
	return readItems(rows, q)
}

const summaryColumns = `priority,recurrence,resume_date,release_date,assignments,planned_start,planned_end,todos,coalesce(board_order,0),id,version,kind,title,parent_id,status,due,mode,query,coalesce(archived_at,''),
 coalesce(created_at,''),coalesce(completed_at,''),
 coalesce((SELECT group_concat(tag,' ') FROM issue_tags WHERE issue_id=items.id),'')`

func readItems(rows *sql.Rows, q item.Search) ([]item.Item, error) {
	defer rows.Close()
	out := []item.Item{}
	for rows.Next() {
		var i item.Item
		var links, assignments, tags, todos string
		if err := rows.Scan(&i.Body, &links, &i.Priority, &i.Recurrence, &i.ResumeDate, &i.ReleaseDate, &assignments, &i.PlannedStart, &i.PlannedEnd, &todos, &i.BoardOrder, &i.ID, &i.Version, &i.Kind, &i.Title, &i.Parent, &i.Status, &i.Due, &i.Mode, &i.Query, &i.Archived, &i.CreatedAt, &i.CompletedAt, &tags); err != nil {
			return nil, err
		}
		if !q.MatchesTitle(i.Title) {
			continue
		}
		if !q.Summary {
			if err := json.Unmarshal([]byte(links), &i.RelatedURLs); err != nil {
				return nil, err
			}
		}
		if err := json.Unmarshal([]byte(assignments), &i.Assignments); err != nil {
			return nil, err
		}
		if err := json.Unmarshal([]byte(todos), &i.Todos); err != nil {
			return nil, err
		}
		i.Tags = strings.Fields(tags)
		out = append(out, i)
	}
	return out, rows.Err()
}

// Match the same filters as ListItems without decoding the same items twice.
func (s DB) MatchingIDs(q item.Search) ([]int64, error) {
	where, args := s.predicates(q)
	rows, err := s.db.Query("SELECT id,title FROM items"+where+" ORDER BY id", args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	ids := []int64{}
	for rows.Next() {
		var id int64
		var title string
		if err := rows.Scan(&id, &title); err != nil {
			return nil, err
		}
		if q.MatchesTitle(title) {
			ids = append(ids, id)
		}
	}
	return ids, rows.Err()
}

// Narrow the rows before loading bodies, tags and Todo lists.
func (s DB) predicates(q item.Search) (string, []any) {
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
	if len(q.Priorities)+len(q.MemberOf)+len(q.Assignees) != 0 {
		clauses = append(clauses, "kind='issue'")
	}
	for _, priority := range q.Priorities {
		add("priority=?", priority)
	}
	for _, user := range q.Assignees {
		if user == "me" {
			user = s.actor
		}
		if user == "" {
			return " WHERE 0", nil
		}
		add("EXISTS (SELECT 1 FROM json_each(assignments) WHERE json_extract(value,'$.user')=?)", user)
	}
	for _, id := range q.MemberOf {
		if len(s.members[id]) == 0 {
			return " WHERE 0", nil
		}
		users, _ := json.Marshal(s.members[id])
		add("EXISTS (SELECT 1 FROM json_each(assignments) WHERE json_extract(value,'$.user') IN (SELECT value FROM json_each(?)))", string(users))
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
