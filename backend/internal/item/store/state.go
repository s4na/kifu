package store

import (
	"encoding/json"

	"github.com/s4na/kifu/internal/issue"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

//declscope:shared // Item mutations need the same persisted issue state.
func issueState(tx sqlite.Tx, id int64) (issue.State, error) {
	var state issue.State
	var rows string
	err := tx.QueryRow("SELECT assignments,status,coalesce(completed_at,'') FROM items WHERE id=? AND kind='issue'", id).Scan(&rows, &state.Status, &state.CompletedAt)
	if err == nil {
		err = json.Unmarshal([]byte(rows), &state.Assignments)
	}
	return state, err
}
