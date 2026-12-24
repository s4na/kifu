package item

import (
	"errors"

	"github.com/s4na/kifu/internal/issue"
)

type MoveStore interface {
	Move(m Move) (Move, error)
}

type Move struct {
	ID      int64  `json:"id"`
	Version int64  `json:"version"`
	Status  string `json:"status"`
	Before  int64  `json:"before_id,omitempty"`
}

func (s Service) Move(m Move) (Move, error) {
	if !issue.ValidStatus(m.Status) || m.ID <= 0 || m.Before == m.ID {
		return m, errors.New("移動先が正しくありません")
	}
	return s.stores.Board.Move(m)
}
