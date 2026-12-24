package comment_test

import (
	"testing"
	"time"

	"github.com/s4na/kifu/internal/comment"
	"github.com/s4na/kifu/internal/directory"
)

type captureComment struct{ comment.Store }

func (captureComment) Insert(c comment.Comment, _ map[string]bool) (comment.Comment, error) {
	return c, nil
}

func TestCommentClock(t *testing.T) {
	s := comment.New(captureComment{}, directory.Directory{}, func() time.Time { return time.Unix(0, 0) })
	c, err := s.Add(comment.NewComment{ItemID: 1, Body: "test"})
	if err != nil || c.CreatedAt != "1970-01-01T00:00:00Z" {
		t.Fatal(c, err)
	}
}
