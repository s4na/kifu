package sqlite

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"strings"

	"github.com/s4na/kifu/internal/domain/item"
)

var digits = regexp.MustCompile(`[0-9]+`)

// Sort numbered titles such as 作業2 before 作業10 without converting long IDs to ints.
func sortKey(value string) string {
	return digits.ReplaceAllStringFunc(strings.ToLower(value), func(run string) string {
		n := strings.TrimLeft(run, "0")
		return fmt.Sprintf("%010d%s", len(n), n)
	})
}

func (s DB) Lookup(ctx context.Context, q item.Lookup) ([]item.ItemOption, error) {
	// Two exact matches are enough to reject an ambiguous voice command.
	where, arg := "title=? LIMIT 2", q.Title
	if len(q.IDs) > 0 {
		ids, err := json.Marshal(q.IDs)
		if err != nil {
			return nil, err
		}
		where, arg = "id IN (SELECT value FROM json_each(?))", string(ids)
	}
	rows, err := s.db.QueryContext(ctx, "SELECT id,kind,title,coalesce(archived_at,'') FROM items WHERE "+where, arg)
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

func (s DB) Browse(ctx context.Context, q item.Search, b item.Browse) (item.Page, error) {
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
			return item.Page{}, err
		}
		ids = tree
		args = append(args, b.Offset+b.Limit+1)
	}
	if paged {
		ids += " LIMIT ? OFFSET ?"
		args = append(args, b.Limit+1, b.Offset)
	}
	const columns = "'',''," + summaryColumns
	rows, err := s.db.QueryContext(ctx, "WITH page(page_id) AS ("+ids+") SELECT "+columns+" FROM page CROSS JOIN items ON items.id=page.page_id", args...)
	if err != nil {
		return item.Page{}, err
	}
	items, err := readItems(rows, item.Search{Summary: true})
	if err != nil {
		return item.Page{}, err
	}
	page := item.Page{Items: items}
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
func treeIDs(where string, b item.Browse) (string, error) {
	key := map[string]string{
		"": "id", "id": "id", "title": "kifu_sort(title)",
		"status":      "CASE status WHEN 'backlog' THEN 1 WHEN 'todo' THEN 2 WHEN 'in_progress' THEN 3 WHEN 'waiting' THEN 4 WHEN 'done' THEN 5 END",
		"priority":    "CASE priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'normal' THEN 3 WHEN 'low' THEN 4 END",
		"due":         "nullif(due,'')",
		"todos":       "(SELECT avg(json_extract(value,'$.done')) FROM json_each(todos))",
		"tags":        "(SELECT group_concat(kifu_sort(tag),', ') FROM issue_tags WHERE issue_id=items.id)",
		"assignments": "(SELECT group_concat(kifu_sort(json_extract(value,'$.user')),', ') FROM json_each(assignments))",
		"hours":       "(SELECT round(sum(json_extract(value,'$.hours')),8) FROM json_each(assignments))",
	}[b.Sort]
	if key == "" {
		return "", item.ErrInvalid
	}
	dir := " ASC"
	if b.Desc {
		dir = " DESC"
	}
	order := "sort_key" + dir + " NULLS LAST, id"
	if b.Sort == "" || b.Sort == "id" {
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
