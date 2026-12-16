package item

import (
	"context"

	"github.com/s4na/kifu/internal/domain/issue"
)

type Repository interface {
	Browse(context.Context, Search, Browse) (Page, error)
	Lookup(context.Context, Lookup) ([]ItemOption, error)
	FindOptions(context.Context, OptionQuery) ([]ItemOption, error)
	ListItems(Search) ([]Item, error)
	MatchingIDs(Search) ([]int64, error)
	WriteItem(func(Writer) error) error
	SetArchive(Archive, string) error
}

type Writer interface {
	Parent(id int64) (kind string, parent int64, err error)
	IssueState(id int64) (issue.State, error)
	Persist(Item) (Item, error)
}
