package item

import "github.com/s4na/kifu/internal/domain/view"

type Search struct {
	ID      int64
	Kind    string
	Summary bool
	view.Query
}

func search(f Filter) Search {
	return Search{ID: f.ID, Kind: f.Kind, Query: view.Parse(f.Query)}
}
