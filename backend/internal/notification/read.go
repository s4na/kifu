package notification

import (
	"errors"
	"time"
)

func (s Service) Read(in ReadNotification) (NotificationList, error) {
	if s.store.Actor() == "" {
		return NotificationList{}, errLoginRequired
	}
	ids := in.IDs
	if in.ID != 0 && len(ids) == 0 {
		ids = []int64{in.ID}
	} else if in.ID != 0 || len(ids) == 0 || len(ids) > 50 {
		return NotificationList{}, errors.New("既読にする通知を1〜50件指定してください")
	}
	if err := s.store.MarkRead(ids, time.Now().UTC().Format(time.RFC3339Nano)); err != nil {
		return NotificationList{}, err
	}
	return s.List(NotificationFilter{})
}
