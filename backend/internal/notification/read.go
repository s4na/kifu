package notification

import (
	"encoding/json"
	"errors"
	"time"
)

func (s Service) Read(in ReadNotification) (NotificationList, error) {
	if s.DB.Actor == "" {
		return NotificationList{}, errLoginRequired
	}
	ids := in.IDs
	if in.ID != 0 && len(ids) == 0 {
		ids = []int64{in.ID}
	} else if in.ID != 0 || len(ids) == 0 || len(ids) > 50 {
		return NotificationList{}, errors.New("既読にする通知を1〜50件指定してください")
	}
	// Reject the whole batch if any ID is missing, duplicated or belongs to another recipient.
	data, err := json.Marshal(ids)
	if err != nil {
		return NotificationList{}, err
	}
	result, err := s.DB.Exec(`WITH targets AS (
 SELECT id FROM notifications WHERE recipient_id=? AND id IN (SELECT value FROM json_each(?))
)
UPDATE notifications SET read_at=coalesce(read_at,?)
 WHERE id IN (SELECT id FROM targets) AND (SELECT count(*) FROM targets)=?`,
		s.DB.Actor, string(data), time.Now().UTC().Format(time.RFC3339Nano), len(ids))
	if err != nil {
		return NotificationList{}, err
	}
	if n, err := result.RowsAffected(); err != nil {
		return NotificationList{}, err
	} else if n == 0 {
		return NotificationList{}, errors.New("通知が見つかりません")
	}
	return s.List(NotificationFilter{})
}
