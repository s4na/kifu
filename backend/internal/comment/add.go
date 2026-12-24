package comment

import (
	"errors"
	"strings"
	"time"
)

type NewComment struct {
	ItemID   int64  `json:"item_id" yaml:"item_id"`
	ThreadID int64  `json:"thread_id,omitempty" yaml:"thread_id" jsonschema:"Root comment ID on this item. Omit to start a thread."`
	Body     string `json:"body"`
}

func (s Service) Add(input NewComment) (Comment, error) {
	c, err := Prepare(input, time.Now())
	if err != nil {
		return Comment{}, err
	}
	return s.store.Insert(c, mentionedUsers(c.Body, s.Directory))
}

func Prepare(input NewComment, now time.Time) (Comment, error) {
	c := Comment{ItemID: input.ItemID, ThreadID: input.ThreadID, Body: strings.TrimSpace(input.Body), CreatedAt: now.UTC().Format(time.RFC3339Nano)}
	if c.Body == "" {
		return Comment{}, errors.New("コメントを入力してください")
	}
	return c, nil
}
