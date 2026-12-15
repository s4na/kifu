package issue

import (
	"errors"
	"slices"
	"time"
)

type Move struct {
	ID      int64  `json:"id"`
	Version int64  `json:"version"`
	Status  string `json:"status"`
	Before  int64  `json:"before_id,omitempty"`
}

type TodoCheck struct {
	ID      int64  `json:"id"`
	Version int64  `json:"version"`
	Index   int    `json:"index"`
	Title   string `json:"title"`
	Done    bool   `json:"done"`
}

type Service struct{ Repo Repository }

func (s Service) CheckTodo(c TodoCheck) (TodoCheck, error) {
	if c.Index < 0 || c.Title == "" {
		return c, errors.New("Todoが見つかりません")
	}
	var err error
	c.Version, err = s.Repo.UpdateTodo(c)
	return c, err
}

func (s Service) Move(m Move) (Move, error) {
	if !ValidStatus(m.Status) || m.ID <= 0 || m.Before == m.ID {
		return m, errors.New("移動先が正しくありません")
	}
	err := s.Repo.WriteBoard(func(tx BoardWriter) error {
		prev, err := tx.IssueState(m.ID)
		if err != nil {
			return err
		}
		ids, err := tx.Column(m.Status, m.ID)
		if err != nil {
			return err
		}
		at := len(ids)
		if m.Before != 0 {
			at = slices.Index(ids, m.Before)
			if at < 0 {
				return errors.New("移動先が変更されました。再読み込みしてください")
			}
		}
		ids = slices.Insert(ids, at, m.ID)

		m.Version, err = tx.SetPosition(m, prev.CompletionTime(m.Status, time.Now()), ids)
		return err
	})
	return m, err
}
