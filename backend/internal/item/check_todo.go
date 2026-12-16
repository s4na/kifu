package item

import (
	"errors"
	"fmt"

	"github.com/s4na/kifu/internal/activity"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

type TodoCheck struct {
	ID      int64  `json:"id"`
	Version int64  `json:"version"`
	Index   int    `json:"index"`
	Title   string `json:"title"`
	Done    bool   `json:"done"`
}

func (s Service) CheckTodo(c TodoCheck) (TodoCheck, error) {
	if c.Index < 0 || c.Title == "" {
		return c, errors.New("Todoが見つかりません")
	}
	var version int64
	path := fmt.Sprintf("$[%d]", c.Index)
	err := s.DB.Write(func(tx sqlite.Tx) error {
		before, err := snapshot(tx, c.ID)
		if err != nil {
			return err
		}
		var wasDone bool
		if err := tx.QueryRow("SELECT coalesce(json_extract(todos,?),0) FROM items WHERE id=?", path+".done", c.ID).Scan(&wasDone); err != nil {
			return sqlite.UpdateError(err)
		}
		err = tx.QueryRow(`UPDATE items SET todos=json_set(todos,?,json(?)),version=version+1
 WHERE id=? AND kind='issue' AND version=? AND json_extract(todos,?)=? RETURNING version`,
			path+".done", fmt.Sprint(c.Done), c.ID, c.Version, path+".title", c.Title).Scan(&version)
		if err != nil || wasDone == c.Done {
			return sqlite.UpdateError(err)
		}
		action := "uncheck"
		if c.Done {
			action = "check"
		}
		return reversible(tx, activity.Activity{ItemID: c.ID, Action: action, RelatedID: int64(c.Index + 1)}, before)
	})
	c.Version = version
	return c, err
}
