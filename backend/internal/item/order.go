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

// Swap exchanges two visible positions, leaving filtered-out items in place.
// The caller supplies the IDs in their current display order.
type Swap struct {
	First  int64 `json:"first"`
	Second int64 `json:"second"`
}

func (s Service) Swap(pair Swap) (Swap, error) {
	if pair.First <= 0 || pair.Second <= 0 || pair.First == pair.Second {
		return pair, ErrInvalid
	}
	err := s.DB.Write(func(tx sqlite.Tx) error {
		// An untouched item occupies its ID's slot. Swapping slots keeps the order
		// unique without renumbering or changing editable fields and versions.
		result, err := tx.Exec(`WITH positions AS MATERIALIZED (
 SELECT a.id AS first_id,b.id AS second_id,coalesce(a.list_order,a.id) AS x,coalesce(b.list_order,b.id) AS y
 FROM items a JOIN items b ON a.kind=b.kind
 WHERE a.id=? AND b.id=? AND a.kind IN ('initiative','project','issue')
 AND a.archived_at IS NULL AND b.archived_at IS NULL
 )
 UPDATE items SET list_order=CASE WHEN id=first_id THEN y ELSE x END
 FROM positions WHERE id IN (first_id,second_id) AND x<y`, pair.First, pair.Second)
		if err != nil {
			return err
		}
		count, err := result.RowsAffected()
		if err != nil {
			return err
		}
		if count != 2 {
			return ErrConflict
		}
		return nil
	})
	return pair, err
}
