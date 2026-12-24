package activity

type Store interface {
	List(f ActivityFilter) (ActivityList, error)
}

type Service struct {
	//declscope:shared // Operations in the activity slice share one injected store.
	store Store
}

func New(store Store) Service { return Service{store: store} }
