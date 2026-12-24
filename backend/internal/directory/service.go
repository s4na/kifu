package directory

type Store interface {
	LocalUsers() ([]User, error)
	Preferences() (map[string]string, []Group, error)
	SetNickname(actor, name string) error
	UpdateGroup(actor string, in EditGroup) (Group, error)
}

type Service struct {
	//declscope:shared // Operations in the directory slice share one injected store.
	store     Store
	Actor     string
	Directory Directory
}

func New(store Store, actor string, d Directory) Service {
	return Service{store: store, Actor: actor, Directory: d}
}

func (s Service) LocalUsers() ([]User, error) { return s.store.LocalUsers() }

func (s Service) Preferences() (map[string]string, []Group, error) { return s.store.Preferences() }
