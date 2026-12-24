package account

type Store interface {
	LinkIdentity(userID string, i Identity) error
	LookupPassword(handle string) (User, Password, error)
	ResolveIdentity(i Identity) (User, error)
	SavePassword(handle string, p Password) (User, error)
}

type Service struct {
	//declscope:shared // Operations in the account slice share one injected store.
	store Store
}

func New(store Store) Service { return Service{store: store} }

func (s Service) ResolveIdentity(i Identity) (User, error) { return s.store.ResolveIdentity(i) }

func (s Service) LookupPassword(handle string) (User, Password, error) {
	return s.store.LookupPassword(handle)
}
