package item_test

import (
	"testing"

	"github.com/s4na/kifu/internal/item"
)

type board struct{ calls int }

func (b *board) Move(m item.Move) (item.Move, error) {
	b.calls++
	m.Version++
	return m, nil
}

func TestMoveValidatesBeforeWriting(t *testing.T) {
	b := new(board)
	s := item.New(item.Stores{Board: b})
	m := item.Move{ID: 1, Version: 3, Status: "done", Before: 1}
	if _, err := s.Move(m); err == nil || b.calls != 0 {
		t.Fatal("moving before itself reached the store")
	}
	m.Before = 2
	got, err := s.Move(m)
	if err != nil || got.Version != 4 || b.calls != 1 {
		t.Fatal(got, err, b.calls)
	}
}
