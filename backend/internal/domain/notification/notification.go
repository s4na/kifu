// Package notification exposes the current user's inbox. The recipient comes
// from the authenticated session, never from a request field.
package notification

import "errors"

type Notification struct {
	ID        int64  `json:"id"`
	Kind      string `json:"kind" jsonschema:"mention, reply, review, answer or assignment."`
	ActorID   string `json:"actor_id"`
	ItemID    int64  `json:"item_id"`
	Title     string `json:"title"`
	RelatedID int64  `json:"related_id,omitzero" jsonschema:"Comment or review ID if present."`
	CreatedAt string `json:"created_at"`
	ReadAt    string `json:"read_at,omitempty"`
}

type NotificationFilter struct {
	Before int64 `json:"before,omitzero" jsonschema:"Exclusive notification ID cursor for older records."`
}
type ReadNotification struct {
	ID int64 `json:"id"`
}
type NotificationList struct {
	Notifications []Notification `json:"notifications"`
	Unread        int            `json:"unread"`
	Next          int64          `json:"next,omitzero"`
}

type Repository interface {
	ListNotifications(NotificationFilter) (NotificationList, error)
	ReadNotification(ReadNotification) error
}

type Service struct{ Repo Repository }

func (s Service) List(f NotificationFilter) (NotificationList, error) {
	if f.Before < 0 {
		return NotificationList{}, errors.New("通知の ID を確認してください")
	}
	return s.Repo.ListNotifications(f)
}

func (s Service) Read(in ReadNotification) (NotificationList, error) {
	if in.ID < 1 {
		return NotificationList{}, errors.New("既読にする通知を指定してください")
	}
	if err := s.Repo.ReadNotification(in); err != nil {
		return NotificationList{}, err
	}
	return s.List(NotificationFilter{})
}
