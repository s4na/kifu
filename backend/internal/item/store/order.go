package store

import (
	"slices"
	"strconv"

	"github.com/s4na/kifu/internal/persistence/sqlite"
)

//declscope:shared // Ordering operations read column membership consistently.
func column(tx sqlite.Tx, kind, status string, exclude int64) ([]int64, error) {
	// Existing goals and projects without a status belong to the backlog.
	if status == "" {
		status = "backlog"
	}
	match := "status=?"
	if kind != "issue" && status == "backlog" {
		match = "(status=? OR status='')"
	}
	rows, err := tx.Query("SELECT id FROM items WHERE kind=? AND "+match+` AND id!=?
 ORDER BY board_order IS NULL,board_order,id`, kind, status, exclude)
	if err != nil {
		return nil, err
	}
	var ids []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			_ = rows.Close()
			return nil, err
		}
		ids = append(ids, id)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	return ids, nil
}

//declscope:shared // Reordering and moves capture positions for undo.
func rememberPosition(tx sqlite.Tx, kind string, before map[string]string, id int64) error {
	if before == nil {
		return nil
	}
	ids, err := column(tx, kind, before["status"], 0)
	if err != nil {
		return err
	}
	if index := slices.Index(ids, id); index >= 0 {
		before["position"] = strconv.Itoa(index)
	}
	return nil
}

//declscope:shared // Ordering operations persist a contiguous sequence.
func renumber(tx sqlite.Tx, ids []int64) error {
	// Renumbering the other cards does not change their editable fields.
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
