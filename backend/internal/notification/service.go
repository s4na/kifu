package notification

import "time"

type Store interface {
	Actor() string
	List(f NotificationFilter) (NotificationList, error)
	MarkRead(ids []int64, at string) error
}

type Service struct {
	//declscope:shared // Use the clock supplied by the application for operation timestamps.
	now func() time.Time
	//declscope:shared // Operations in the notification slice share one injected store.
	store Store
}

func New(store Store, now func() time.Time) Service { return Service{now: now, store: store} }
