package item

import (
	"context"

	"github.com/s4na/kifu/internal/domain/issue"
)

type Repository interface {
	FindParents(context.Context, ParentQuery) ([]ParentOption, error)
	ListItems(Search) ([]Item, error)
	WriteItem(func(Writer) error) error
	SetArchive(Archive, string) error
}

type Writer interface {
	Parent(id int64) (kind string, parent int64, err error)
	IssueState(id int64) (issue.State, error)
	Persist(Item) (Item, error)
}
