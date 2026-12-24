package item

import "context"

// Lookup resolves references outside the current page without transferring issue bodies.
type Lookup struct {
	IDs   []int64 `json:"ids,omitempty"`
	Title string  `json:"title,omitempty"`
}

func (s Service) Lookup(ctx context.Context, q Lookup) ([]ItemOption, error) {
	if (len(q.IDs) == 0) == (q.Title == "") || len(q.IDs) > 500 {
		return nil, ErrInvalid
	}

	return s.stores.Navigation.Lookup(ctx, q)
}
