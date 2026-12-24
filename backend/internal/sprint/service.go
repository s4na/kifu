package sprint

type Store interface {
	Load() (SprintSettings, error)
	Save(v SprintSettings) (SprintSettings, error)
}

type Service struct {
	//declscope:shared
	store Store
}

func New(store Store) Service { return Service{store: store} }

func (s Service) Load() (SprintSettings, error) { return s.store.Load() }
