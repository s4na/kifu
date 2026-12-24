package store

import (
	"maps"
	"slices"

	"github.com/s4na/kifu/internal/comment"
	notificationstore "github.com/s4na/kifu/internal/notification/store"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

//declscope:shared // Comment writes enqueue notifications in the same transaction.
func (s Repository) notifyComment(tx sqlite.Tx, c comment.Comment, recipients map[string]bool) error {

	if c.ThreadID != 0 {
		var author string
		if err := tx.QueryRow("SELECT author_id FROM comments WHERE id=?", c.ThreadID).Scan(&author); err != nil {
			return err
		}
		// A direct mention takes precedence over the automatic reply
		if !recipients[author] {
			if err := notificationstore.Send(tx, "reply", c.ItemID, c.ID, author); err != nil {
				return err
			}
		}
	}
	return notificationstore.Send(tx, "mention", c.ItemID, c.ID, slices.Sorted(maps.Keys(recipients))...)
}
