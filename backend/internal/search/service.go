package search

type Store interface {
	Find(terms []string, offset int) (SearchResults, error)
}

type Service struct {
	//declscope:shared // Operations in the search slice share one injected store.
	store Store
}

func New(store Store) Service { return Service{store: store} }
