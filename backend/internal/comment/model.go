package comment

import (
	"github.com/s4na/kifu/internal/directory"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

type CommentTarget struct {
	ItemID int64 `json:"item_id"`
}

type Comment struct {
	AuthorID  string `json:"author_id,omitempty"`
	ID        int64  `json:"id"`
	ItemID    int64  `json:"item_id"`
	ThreadID  int64  `json:"thread_id,omitempty"`
	Body      string `json:"body"`
	CreatedAt string `json:"created_at"`
}

type CommentList struct {
	Comments []Comment `json:"comments"`
}

type Service struct {
	DB        sqlite.DB
	Directory directory.Directory
}
