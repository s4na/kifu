package comment

import (
	"errors"
	"strings"
	"time"
)

type Repository interface {
	ListComments(CommentTarget) (CommentList, error)
	InsertComment(Comment) (Comment, error)
}

type Service struct{ Repo Repository }

func (s Service) List(target CommentTarget) (CommentList, error) { return s.Repo.ListComments(target) }

func (s Service) Add(input NewComment) (Comment, error) {
	c, err := Prepare(input, time.Now())
	if err != nil {
		return Comment{}, err
	}
	return s.Repo.InsertComment(c)
}

func Prepare(input NewComment, now time.Time) (Comment, error) {
	c := Comment{ItemID: input.ItemID, ThreadID: input.ThreadID, Body: strings.TrimSpace(input.Body), CreatedAt: now.UTC().Format(time.RFC3339Nano)}
	if c.Body == "" {
		return Comment{}, errors.New("コメントを入力してください")
	}
	return c, nil
}
