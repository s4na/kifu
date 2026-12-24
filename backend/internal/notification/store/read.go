package store

import (
	"encoding/json"
	"errors"
)

func (s Repository) MarkRead(ids []int64, at string) error {
	// Reject the whole batch if any ID is missing, duplicated or belongs to another recipient.
	data, err := json.Marshal(ids)
	if err != nil {
		return err
	}
	result, err := s.DB.Exec(`WITH targets AS (
 SELECT id FROM notifications WHERE recipient_id=? AND id IN (SELECT value FROM json_each(?))
)
UPDATE notifications SET read_at=coalesce(read_at,?)
 WHERE id IN (SELECT id FROM targets) AND (SELECT count(*) FROM targets)=?`,
		s.DB.Actor, string(data), at, len(ids))
	if err != nil {
		return err
	}
	if n, err := result.RowsAffected(); err != nil {
		return err
	} else if n == 0 {
		return errors.New("通知が見つかりません")
	}
	return nil
}
