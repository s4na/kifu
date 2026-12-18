package item

import (
	"context"

	"github.com/s4na/kifu/internal/issue"
)

// Browse is the Web read model. List and Get still return complete editable items.
type Browse struct {
	Mode   string `json:"mode"`
	Query  string `json:"query,omitempty"`
	Status string `json:"status,omitempty"`
	Offset int    `json:"offset,omitempty"`
	Limit  int    `json:"limit,omitempty"`
	Sort   string `json:"sort,omitempty"`
	Desc   bool   `json:"desc,omitempty"`
}

type Page struct {
	Items []Item `json:"items"`
	Next  int64  `json:"next,omitempty" jsonschema:"ID of the first omitted issue, also the insertion point after the last visible card."`
}

func (s Service) Browse(ctx context.Context, b Browse) (Page, error) {
	if b.Offset < 0 || b.Limit < 0 || b.Limit > 200 {
		return Page{}, ErrInvalid
	}
	q := viewSearch(b.Mode, b.Query)
	switch b.Mode {
	case "navigation":
		q.Kind = ""
	case "dashboard", "progress", "gantt", "schedule":
	case "kanban":
		if !issue.ValidStatus(b.Status) {
			return Page{}, ErrInvalid
		}
		q.Statuses = append(q.Statuses, b.Status)
		if b.Limit == 0 {
			b.Limit = 15
		}
	case "list":
		if b.Limit == 0 {
			b.Limit = 40
		}
	default:
		return Page{}, ErrInvalid
	}
	where, args := s.predicates(q)
	if b.Mode == "dashboard" {
		where += " AND (coalesce(archived_at,'')='' OR status='done')"
	}
	if b.Mode == "navigation" {
		if where == "" {
			where = " WHERE 1"
		}
		where += " AND kind != 'issue'"
	}
	for _, word := range q.Words {
		where += " AND instr(kifu_lower(title),?)>0"
		args = append(args, word)
	}
	// Narrow to the page IDs before reading structured fields and tags. A CROSS
	// JOIN keeps SQLite's traversal order when looking up the individual rows.
	ids := "SELECT id FROM items" + where + " ORDER BY id"
	paged := b.Mode == "kanban" || b.Mode == "list"
	if b.Mode == "kanban" {
		ids = "SELECT id FROM items" + where + " ORDER BY board_order ASC NULLS LAST,id"
	} else if b.Mode == "list" {
		tree, err := treeIDs(where, b)
		if err != nil {
			return Page{}, err
		}
		ids = tree
		args = append(args, b.Offset+b.Limit+1)
	}
	if paged {
		ids += " LIMIT ? OFFSET ?"
		args = append(args, b.Limit+1, b.Offset)
	}
	const columns = "'',''," + summaryColumns
	query := "WITH page(page_id) AS (" + ids + ") SELECT " + columns + " FROM page CROSS JOIN items ON items.id=page.page_id"
	if b.Mode == "navigation" {
		query = "SELECT " + columns + " FROM items" + where + " ORDER BY coalesce(list_order,id)"
	}
	rows, err := s.DB.QueryContext(ctx, query, args...)
	if err != nil {
		return Page{}, err
	}
	items, err := readItems(rows, listQuery{Summary: true})
	if err != nil {
		return Page{}, err
	}
	page := Page{Items: items}
	if paged && len(items) > b.Limit {
		page.Next = items[b.Limit].ID
		page.Items = items[:b.Limit]
	}
	return page, nil
}

// Traverse matching parents before their children. The recursive queue prioritizes
// depth, then sibling order. A filtered-out parent makes its child a root.
// Look up child IDs by parent before checking the filters. Otherwise SQLite
// may rescan the entire status index for each parent.
func treeIDs(where string, b Browse) (string, error) {
	key := map[string]string{
		"": "coalesce(list_order,id)", "id": "id", "title": "kifu_sort(title)",
		"priority":    "CASE priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'normal' THEN 3 WHEN 'low' THEN 4 END",
		"status":      "CASE status WHEN 'backlog' THEN 1 WHEN 'todo' THEN 2 WHEN 'in_progress' THEN 3 WHEN 'waiting' THEN 4 WHEN 'done' THEN 5 END",
		"due":         "nullif(due,'')",
		"todos":       "(SELECT avg(json_extract(value,'$.done')) FROM json_each(todos))",
		"tags":        "(SELECT group_concat(kifu_sort(tag),', ') FROM issue_tags WHERE issue_id=items.id)",
		"assignments": "(SELECT group_concat(kifu_sort(json_extract(value,'$.user')),', ') FROM json_each(assignments))",
		"hours":       "(SELECT round(sum(coalesce(json_extract(value,'$.actual_hours'),0)),8) FROM json_each(assignments))",
	}[b.Sort]
	if key == "" {
		return "", ErrInvalid
	}
	dir := " ASC"
	if b.Desc {
		dir = " DESC"
	}
	order := "sort_key" + dir + " NULLS LAST, id"
	if b.Sort == "id" {
		order = "id" + dir
	}
	return `WITH RECURSIVE matches AS NOT MATERIALIZED (
 SELECT id,parent_id,` + key + ` AS sort_key FROM items` + where + `
 ), roots AS (
 SELECT m.id,m.sort_key FROM matches m
 WHERE m.parent_id=0 OR NOT EXISTS(SELECT 1 FROM matches p WHERE p.id=m.parent_id)
 ORDER BY ` + order + ` LIMIT ?
 ), walk(id,depth,missing,sort_key) AS (
 SELECT id,0,sort_key IS NULL,sort_key FROM roots
 UNION ALL
 SELECT c.id,w.depth+1,c.sort_key IS NULL,c.sort_key
 FROM walk w CROSS JOIN items child INDEXED BY items_parent_id ON child.parent_id=w.id
 CROSS JOIN matches c ON c.id=child.id
 ORDER BY 2 DESC,3,4` + dir + `,1
 ) SELECT id FROM walk`, nil
}
