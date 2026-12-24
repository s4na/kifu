package view

type Store interface {
	ListScopedViews(ScopedFilter) ([]ScopedView, error)
	Remove(v ScopedVersion) error
	SaveScopedView(v ScopedView) (ScopedView, error)
}

type ScopedService struct {
	//declscope:shared // Operations in the view slice share one injected store.
	store Store
}

func New(store Store) ScopedService { return ScopedService{store: store} }

func (s ScopedService) ListScopedViews(q ScopedFilter) ([]ScopedView, error) {
	return s.store.ListScopedViews(q)
}
