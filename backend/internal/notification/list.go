package notification

import "errors"

func (s Service) List(f NotificationFilter) (NotificationList, error) {
	if f.Before < 0 {
		return NotificationList{}, errors.New("通知の ID を確認してください")
	}
	out := NotificationList{Notifications: []Notification{}}
	if s.DB.Actor == "" {
		return out, errLoginRequired
	}
	if err := s.DB.QueryRow("SELECT count(*) FROM notifications WHERE recipient_id=? AND read_at IS NULL", s.DB.Actor).Scan(&out.Unread); err != nil {
		return out, err
	}
	query := `SELECT n.id,n.kind,n.actor_id,n.item_id,i.title,n.related_id,n.created_at,coalesce(n.read_at,'')
 FROM notifications n JOIN items i ON i.id=n.item_id WHERE n.recipient_id=?`
	args := []any{s.DB.Actor}
	if f.Before != 0 {
		query += " AND n.id<?"
		args = append(args, f.Before)
	}
	rows, err := s.DB.Query(query+" ORDER BY n.id DESC LIMIT 51", args...)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		if len(out.Notifications) == 50 {
			out.Next = out.Notifications[49].ID
			break
		}
		var n Notification
		if err := rows.Scan(&n.ID, &n.Kind, &n.ActorID, &n.ItemID, &n.Title, &n.RelatedID, &n.CreatedAt, &n.ReadAt); err != nil {
			return out, err
		}
		out.Notifications = append(out.Notifications, n)
	}
	return out, rows.Err()
}
