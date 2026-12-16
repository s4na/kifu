package item

import (
	"database/sql"
	"encoding/json"
	"errors"

	"github.com/s4na/kifu/internal/issue"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

func updateError(err error) error {
	if errors.Is(err, sql.ErrNoRows) {
		return ErrConflict
	}
	return err
}

func issueState(tx sqlite.Tx, id int64) (issue.State, error) {
	var state issue.State
	var rows string
	err := tx.QueryRow("SELECT assignments,status,coalesce(completed_at,'') FROM items WHERE id=? AND kind='issue'", id).Scan(&rows, &state.Status, &state.CompletedAt)
	if err == nil {
		err = json.Unmarshal([]byte(rows), &state.Assignments)
	}
	return state, err
}
