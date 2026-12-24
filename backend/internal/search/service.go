package search

type Store interface {
	Find(terms []string, offset int) (SearchResults, error)
}

type Service struct{ store Store }

func New(store Store) Service { return Service{store: store} }
