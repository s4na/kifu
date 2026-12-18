package item

import (
	"slices"
	"strconv"

	"github.com/s4na/kifu/internal/persistence/sqlite"
)

func column(tx sqlite.Tx, status string, exclude int64) ([]int64, error) {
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

func rememberPosition(tx sqlite.Tx, before map[string]string, id int64) error {
	ids, err := column(tx, before["status"], 0)
	if err != nil {
		return err
	}
	if index := slices.Index(ids, id); index >= 0 {
		before["position"] = strconv.Itoa(index)
	}
	return nil
}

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
