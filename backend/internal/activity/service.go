package activity

type Store interface {
	List(f ActivityFilter) (ActivityList, error)
}

type Service struct{ store Store }

func New(store Store) Service { return Service{store: store} }
