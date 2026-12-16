package comment

import "github.com/s4na/kifu/internal/persistence/sqlite"

type Service struct{ DB sqlite.DB }

type Comment struct {
	ID        int64  `json:"id"`
	ItemID    int64  `json:"item_id"`
	ThreadID  int64  `json:"thread_id,omitempty"`
	Body      string `json:"body"`
	CreatedAt string `json:"created_at"`
}
