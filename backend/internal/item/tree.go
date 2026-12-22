package item

import (
	"encoding/json"
	"errors"

	"github.com/s4na/kifu/internal/issue"
)

// TreeRow contains just the fields needed to display the hierarchy.
type TreeRow struct {
	ID, Parent          int64
	Kind, Title, Status string
	Archived            bool
	Todos               []issue.Todo
}

// TreeRows reads a subtree in one snapshot. Keep archived ancestors so an
// active child never disappears or appears under the wrong parent.
func (s Service) TreeRows(kind string, id int64) ([]TreeRow, error) {
	const fields = "id,parent_id,kind,title,status,coalesce(archived_at,'')!='',todos"
	query := "SELECT " + fields + " FROM items WHERE kind IN ('initiative','project','issue')"
	var args []any
	if id != 0 {
		query = `WITH RECURSIVE subtree(id) AS (
 SELECT id FROM items WHERE id=? AND kind=?
 UNION SELECT child.id FROM items child JOIN subtree ON child.parent_id=subtree.id
 ) SELECT ` + fields + ` FROM items WHERE id IN (SELECT id FROM subtree)`
		args = []any{id, kind}
	} else if kind == "issue" {
		query += " AND kind='issue'"
	} else if kind == "project" {
		query += " AND kind!='initiative'"
	}
	rows, err := s.DB.Query(query+" ORDER BY id", args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var result []TreeRow
	for rows.Next() {
		var row TreeRow
		var todos string
		if err := rows.Scan(&row.ID, &row.Parent, &row.Kind, &row.Title, &row.Status, &row.Archived, &todos); err != nil {
			return nil, err
		}
		if err := json.Unmarshal([]byte(todos), &row.Todos); err != nil {
			return nil, err
		}
		result = append(result, row)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if id != 0 && len(result) == 0 {
		return nil, errors.New("指定した種類と ID の項目が見つかりません")
	}
	return result, nil
}
