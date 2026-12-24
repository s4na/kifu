package item

import (
	"errors"
	"slices"
	"time"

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

func (m Move) CompletionTime(kind string, previous issue.State, at time.Time) (string, error) {
	switch kind {
	case "issue":
		return previous.CompletionTime(m.Status, at), nil
	case "initiative", "project":
		return "", nil
	default:
		return "", ErrInvalid
	}
}

// Place inserts the card into a column that excludes the moving card.
func (m Move) Place(ids []int64) ([]int64, error) {
	at := len(ids)
	if m.Before != 0 {
		at = slices.Index(ids, m.Before)
		if at < 0 {
			return nil, errors.New("移動先が変更されました。再読み込みしてください")
		}
	}
	return slices.Insert(ids, at, m.ID), nil
}
