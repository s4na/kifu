package notification

type Store interface {
	Actor() string
	List(f NotificationFilter) (NotificationList, error)
	MarkRead(ids []int64, at string) error
}

type Service struct {
	//declscope:shared // Operations in the notification slice share one injected store.
	store Store
}

func New(store Store) Service { return Service{store: store} }
