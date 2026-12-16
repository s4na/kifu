package sqlite

import (
	"fmt"

	"github.com/s4na/kifu/internal/domain/activity"
	"github.com/s4na/kifu/internal/domain/issue"
)

func (s DB) UpdateTodo(c issue.TodoCheck) (int64, error) {
	var version int64
	path := fmt.Sprintf("$[%d]", c.Index)
	err := s.write(func(tx writer) error {
		var wasDone bool
		if err := tx.QueryRow("SELECT coalesce(json_extract(todos,?),0) FROM items WHERE id=?", path+".done", c.ID).Scan(&wasDone); err != nil {
			return updateError(err)
		}
		err := tx.QueryRow(`UPDATE items SET todos=json_set(todos,?,json(?)),version=version+1
 WHERE id=? AND kind='issue' AND version=? AND json_extract(todos,?)=? RETURNING version`,
			path+".done", fmt.Sprint(c.Done), c.ID, c.Version, path+".title", c.Title).Scan(&version)
		if err != nil || wasDone == c.Done {
			return updateError(err)
		}
		action := "uncheck"
		if c.Done {
			action = "check"
		}
		return tx.record(activity.Activity{ItemID: c.ID, Action: action, RelatedID: int64(c.Index + 1)})
	})
	return version, err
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

func (tx writer) SetPosition(m issue.Move, completed string, ids []int64) (int64, error) {
	var version int64
	prev, err := tx.IssueState(m.ID)
	if err != nil {
		return 0, err
	}
	err = tx.QueryRow(`UPDATE items SET status=?,completed_at=nullif(?,''),version=version+1
 WHERE kind='issue' AND id=? AND version=? RETURNING version`, m.Status, completed, m.ID, m.Version).Scan(&version)
	if err != nil {
		return 0, updateError(err)
	}
	// Renumbering the other cards does not change their editable fields.
	stmt, err := tx.Prepare("UPDATE items SET board_order=? WHERE id=? AND board_order IS NOT ?")
	if err != nil {
		return 0, err
	}
	defer stmt.Close()
	for n, id := range ids {
		if _, err := stmt.Exec(n+1, id, n+1); err != nil {
			return 0, err
		}
	}
	a := activity.Activity{ItemID: m.ID, Action: "move"}
	if prev.Status != m.Status {
		a.FromStatus = prev.Status
		a.ToStatus = m.Status
	}
	return version, tx.record(a)
}
