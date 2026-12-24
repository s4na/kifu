package item

import "errors"

type TodoCheck struct {
	ID      int64  `json:"id"`
	Version int64  `json:"version"`
	Index   int    `json:"index"`
	Title   string `json:"title"`
	Done    bool   `json:"done"`
}

func (s Service) CheckTodo(c TodoCheck) (TodoCheck, error) {
	if c.Index < 0 || c.Title == "" {
		return c, errors.New("TODOが見つかりません")
	}
	return s.stores.Edit.CheckTodo(c)
}
