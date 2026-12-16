package notification

import (
	"database/sql"
	"errors"
	"time"
)

func (s Service) Read(in ReadNotification) (NotificationList, error) {
	if in.ID < 1 {
		return NotificationList{}, errors.New("既読にする通知を指定してください")
	}
	if err := s.markRead(in); err != nil {
		return NotificationList{}, err
	}
	return s.List(NotificationFilter{})
}

func (s Service) markRead(in ReadNotification) error {
	if s.DB.Actor == "" {
		return errLoginRequired
	}
	var id int64
	err := s.DB.QueryRow(`UPDATE notifications SET read_at=coalesce(read_at,?)
 WHERE id=? AND recipient_id=? RETURNING id`, time.Now().UTC().Format(time.RFC3339Nano), in.ID, s.DB.Actor).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return errors.New("通知が見つかりません")
	}
	return err
}
