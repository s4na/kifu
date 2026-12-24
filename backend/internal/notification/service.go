package notification

type Store interface {
	Actor() string
	List(f NotificationFilter) (NotificationList, error)
	MarkRead(ids []int64, at string) error
}

type Service struct {
	//declscope:shared
	store Store
}

func New(store Store) Service { return Service{store: store} }
