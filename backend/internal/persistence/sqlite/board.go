package sqlite

import (
	"fmt"

	"github.com/s4na/kifu/internal/domain/issue"
)

func (s DB) UpdateTodo(c issue.TodoCheck) error {
	path := fmt.Sprintf("$[%d]", c.Index)
	return s.db.QueryRow(`UPDATE items SET todos=json_set(todos,?,json(?))
 WHERE id=? AND kind='issue' AND json_extract(todos,?)=? RETURNING id`,
		path+".done", fmt.Sprint(c.Done), c.ID, path+".title", c.Title).Scan(&c.ID)
}

func (tx writer) Column(status string, exclude int64) ([]int64, error) {
	rows, err := tx.Query(`SELECT id FROM items WHERE kind='issue' AND status=? AND id!=?
 ORDER BY board_order IS NULL,board_order,id`, status, exclude)
	if err != nil {
		return nil, err
	}
	var ids []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return nil, err
		}
		ids = append(ids, id)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	return ids, nil
}

func (tx writer) SetPosition(id int64, status, completed string, ids []int64) error {
	if _, err := tx.Exec("UPDATE items SET status=?,completed_at=nullif(?,'') WHERE kind='issue' AND id=?", status, completed, id); err != nil {
		return err
	}
	stmt, err := tx.Prepare("UPDATE items SET board_order=? WHERE id=? AND board_order IS NOT ?")
	if err != nil {
		return err
	}
	defer stmt.Close()
	for n, id := range ids {
		if _, err := stmt.Exec(n+1, id, n+1); err != nil {
			return err
		}
	}
	return nil
}
