package item

import (
	"context"
	"strings"

	"github.com/s4na/kifu/internal/issue"
)

type BrowseStore interface {
	Browse(ctx context.Context, b Browse) (Page, error)
	Lookup(ctx context.Context, q Lookup) ([]ItemOption, error)
	Options(ctx context.Context, q OptionQuery) ([]ItemOption, error)
}

// Browse is the Web read model. List and Get still return complete editable items.
type Browse struct {
	Scope  string `json:"scope,omitempty"`
	Mode   string `json:"mode"`
	Query  string `json:"query,omitempty"`
	Status string `json:"status,omitempty"`
	Offset int    `json:"offset,omitempty"`
	Limit  int    `json:"limit,omitempty"`
	Sort   string `json:"sort,omitempty"`
	Desc   bool   `json:"desc,omitempty"`
}

type Page struct {
	ProjectIDs []int64 `json:"project_ids,omitempty"`
	Items      []Item  `json:"items"`
	Next       int64   `json:"next,omitempty" jsonschema:"ID of the first omitted issue, also the insertion point after the last visible card."`
}

func (s Service) Browse(ctx context.Context, b Browse) (Page, error) {
	if b.Offset < 0 || b.Limit < 0 || b.Limit > 200 {
		return Page{}, ErrInvalid
	}
	switch b.Mode {
	case "navigation", "dashboard", "progress", "gantt", "schedule":
	case "kanban":
		if !issue.ValidStatus(b.Status) {
			return Page{}, ErrInvalid
		}
		if b.Limit == 0 {
			b.Limit = 15
		}
	case "list":
		if b.Scope == "" {
			b.Scope = "issues"
		}
		if b.Scope == "sidebar" || strings.HasPrefix(b.Scope, "initiative:") {
			return Page{}, ErrInvalid
		}

		if b.Limit == 0 {
			b.Limit = 40
		}
	default:
		return Page{}, ErrInvalid
	}

	return s.stores.Navigation.Browse(ctx, b)
}
