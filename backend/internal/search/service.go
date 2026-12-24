package search

type Store interface {
	Find(terms []string, offset int) (SearchResults, error)
}

type Service struct {
	//declscope:shared
	store Store
}

func New(store Store) Service { return Service{store: store} }
