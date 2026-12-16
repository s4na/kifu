package comment

type CommentTarget struct {
	ItemID int64 `json:"item_id"`
}

type NewComment struct {
	ItemID   int64  `json:"item_id" yaml:"item_id"`
	ThreadID int64  `json:"thread_id,omitempty" yaml:"thread_id" jsonschema:"Root comment ID on this item. Omit to start a thread."`
	Body     string `json:"body"`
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
