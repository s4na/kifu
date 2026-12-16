package sqlite

import (
	"database/sql"
	"encoding/json"
	"errors"
	"maps"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/s4na/kifu/internal/domain/comment"
	"github.com/s4na/kifu/internal/domain/directory"
	"github.com/s4na/kifu/internal/domain/issue"
	"github.com/s4na/kifu/internal/domain/notification"
)

var errLoginRequired = errors.New("ログインが必要です")

func (s DB) ListNotifications(f notification.NotificationFilter) (notification.NotificationList, error) {
	out := notification.NotificationList{Notifications: []notification.Notification{}}
	if s.actor == "" {
		return out, errLoginRequired
	}
	if err := s.db.QueryRow("SELECT count(*) FROM notifications WHERE recipient_id=? AND read_at IS NULL", s.actor).Scan(&out.Unread); err != nil {
		return out, err
	}
	query := `SELECT n.id,n.kind,n.actor_id,n.item_id,i.title,n.related_id,n.created_at,coalesce(n.read_at,'')
 FROM notifications n JOIN items i ON i.id=n.item_id WHERE n.recipient_id=?`
	args := []any{s.actor}
	if f.Before != 0 {
		query += " AND n.id<?"
		args = append(args, f.Before)
	}
	rows, err := s.db.Query(query+" ORDER BY n.id DESC LIMIT 51", args...)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		if len(out.Notifications) == 50 {
			out.Next = out.Notifications[49].ID
			break
		}
		var n notification.Notification
		if err := rows.Scan(&n.ID, &n.Kind, &n.ActorID, &n.ItemID, &n.Title, &n.RelatedID, &n.CreatedAt, &n.ReadAt); err != nil {
			return out, err
		}
		out.Notifications = append(out.Notifications, n)
	}
	return out, rows.Err()
}

func (s DB) ReadNotification(in notification.ReadNotification) error {
	if s.actor == "" {
		return errLoginRequired
	}
	var id int64
	err := s.db.QueryRow(`UPDATE notifications SET read_at=coalesce(read_at,?)
 WHERE id=? AND recipient_id=? RETURNING id`, time.Now().UTC().Format(time.RFC3339Nano), in.ID, s.actor).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return errors.New("通知が見つかりません")
	}
	return err
}

// Store recipients at the time of the event, even when a group's membership
// later changes. The originating transaction owns the notification writes.
func (tx writer) notify(kind string, itemID, relatedID int64, recipients ...string) error {
	if len(recipients) == 0 || len(recipients) == 1 && (recipients[0] == "" || recipients[0] == tx.actor) {
		return nil
	}
	ids, err := json.Marshal(recipients)
	if err != nil {
		return err
	}
	_, err = tx.Exec(`INSERT INTO notifications(recipient_id,actor_id,item_id,kind,related_id,created_at)
 SELECT value,?,?,?,?,? FROM json_each(?) WHERE value<>'' AND value<>?`,
		tx.actor, itemID, kind, relatedID, time.Now().UTC().Format(time.RFC3339Nano), string(ids), tx.actor)
	return err
}

func (tx writer) notifyAssignments(itemID int64, current []issue.Assignment, previous string) error {
	if len(current) == 0 || len(tx.directory.Users) == 0 {
		return nil
	}
	var old []issue.Assignment
	if previous != "" {
		if err := json.Unmarshal([]byte(previous), &old); err != nil {
			return err
		}
	}
	var recipients []string
	for _, row := range current {
		if !slices.ContainsFunc(old, func(p issue.Assignment) bool { return p.User == row.User }) && tx.directory.Has(row.User) {
			recipients = append(recipients, row.User)
		}
	}
	return tx.notify("assignment", itemID, 0, recipients...)
}

// Only explicit directory tokens are mentions. Nicknames and email addresses
// can change or be shared by more than one person.
var mention = regexp.MustCompile(`@\{(user|team|group):([a-zA-Z0-9_.:-]{1,128})\}`)

func mentionedUsers(body string, d directory.Directory) map[string]bool {
	if len(d.Users) == 0 || !strings.Contains(body, "@{") {
		return nil
	}
	tokens := map[string]bool{}
	for _, m := range mention.FindAllStringSubmatch(body, -1) {
		tokens[m[1]+":"+m[2]] = true
	}
	recipients := map[string]bool{}
	for prefix, groups := range map[string][]directory.Group{"group:": d.Groups, "team:": d.Teams} {
		for _, g := range groups {
			if tokens[prefix+g.ID] {
				for _, id := range g.Members {
					tokens["user:"+id] = true
				}
			}
		}
	}
	for _, u := range d.Users {
		if tokens["user:"+u.ID] {
			recipients[u.ID] = true
		}
	}
	return recipients
}

func (tx writer) notifyComment(c comment.Comment) error {
	recipients := mentionedUsers(c.Body, tx.directory)
	if c.ThreadID != 0 {
		var author string
		if err := tx.QueryRow("SELECT author_id FROM comments WHERE id=?", c.ThreadID).Scan(&author); err != nil {
			return err
		}
		// A direct mention takes precedence over the automatic reply notification.
		if !recipients[author] {
			if err := tx.notify("reply", c.ItemID, c.ID, author); err != nil {
				return err
			}
		}
	}
	return tx.notify("mention", c.ItemID, c.ID, slices.Sorted(maps.Keys(recipients))...)
}
