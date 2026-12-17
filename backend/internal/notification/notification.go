// Package notification exposes the current user's inbox. The recipient comes
// from the authenticated session, never from a request field.
package notification

import (
	"errors"

	"github.com/s4na/kifu/internal/persistence/sqlite"
)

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
	ID  int64   `json:"id,omitzero"`
	IDs []int64 `json:"ids,omitempty" jsonschema:"Up to 50 visible notification IDs, instead of id."`
}

type NotificationList struct {
	Notifications []Notification `json:"notifications"`
	Unread        int            `json:"unread"`
	Next          int64          `json:"next,omitzero"`
}

var errLoginRequired = errors.New("ログインが必要です")

type Service struct{ DB sqlite.DB }
