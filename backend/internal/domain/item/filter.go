package item

import "github.com/s4na/kifu/internal/domain/view"

type Search struct {
	ID             int64
	Kind           string
	Summary        bool
	HasReleaseDate bool
	view.Query
}

func search(f Filter) Search {
	return Search{ID: f.ID, Kind: f.Kind, Query: view.Parse(f.Query)}
}

func viewSearch(mode, query string) Search {
	return Search{Kind: "issue", Query: view.Parse(query), HasReleaseDate: mode == "schedule"}
}

func (s Service) ListView(mode, query string) ([]Item, error) {
	return s.Repo.ListItems(viewSearch(mode, query))
}
