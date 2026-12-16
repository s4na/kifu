package item

import (
	"context"

	"github.com/s4na/kifu/internal/domain/issue"
	"github.com/s4na/kifu/internal/domain/view"
)

// Browse is the Web read model. List and Get still return complete editable items.
type Browse struct {
	Mode   string `json:"mode"`
	Query  string `json:"query,omitempty"`
	Status string `json:"status,omitempty"`
	Offset int    `json:"offset,omitempty"`
	Limit  int    `json:"limit,omitempty"`
	Sort   string `json:"sort,omitempty"`
	Desc   bool   `json:"desc,omitempty"`
}

type Page struct {
	Items []Item `json:"items"`
	Next  int64  `json:"next,omitempty" jsonschema:"ID of the first omitted issue, also the insertion point after the last visible card."`
}

func (s Service) Browse(ctx context.Context, b Browse) (Page, error) {
	if b.Offset < 0 || b.Limit < 0 || b.Limit > 200 {
		return Page{}, ErrInvalid
	}
	q := Search{Kind: "issue", Query: view.Parse(b.Query)}
	switch b.Mode {
	case "navigation":
		q.Kind = ""
	case "dashboard", "progress", "gantt", "schedule":
	case "kanban":
		if !issue.ValidStatus(b.Status) {
			return Page{}, ErrInvalid
		}
		q.Statuses = append(q.Statuses, b.Status)
		if b.Limit == 0 {
			b.Limit = 15
		}
	case "list":
		if b.Limit == 0 {
			b.Limit = 40
		}
	default:
		return Page{}, ErrInvalid
	}
	return s.Repo.Browse(ctx, q, b)
}

// Lookup resolves references outside the current page without transferring issue bodies.
type Lookup struct {
	IDs   []int64 `json:"ids,omitempty"`
	Title string  `json:"title,omitempty"`
}

func (s Service) Lookup(ctx context.Context, q Lookup) ([]ItemOption, error) {
	if (len(q.IDs) == 0) == (q.Title == "") || len(q.IDs) > 500 {
		return nil, ErrInvalid
	}
	return s.Repo.Lookup(ctx, q)
}
