package notification

import "errors"

func (s Service) List(f NotificationFilter) (NotificationList, error) {
	if f.Before < 0 {
		return NotificationList{}, errors.New("通知の ID を確認してください")
	}
	out := NotificationList{Notifications: []Notification{}}
	if s.store.Actor() == "" {
		return out, errLoginRequired
	}
	return s.store.List(f)
}
