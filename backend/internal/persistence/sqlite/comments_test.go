package sqlite

import (
	"path/filepath"
	"testing"

	"github.com/s4na/kifu/internal/domain/comment"
	"github.com/s4na/kifu/internal/domain/item"
)

func TestComments(t *testing.T) {
	path := filepath.Join(t.TempDir(), "test.db")
	s, err := openTest(path)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { s.Close() }()
	for _, kind := range []string{"initiative", "project", "issue", "view"} {
		if _, err := s.Items.Save(item.Item{Kind: kind, Title: kind, Mode: map[string]string{"view": "list"}[kind]}); err != nil {
			t.Fatal(err)
		}
	}
	for id := int64(1); id <= 3; id++ {
		if _, err := s.Comments.Add(comment.NewComment{ItemID: id, ThreadID: 0, Body: "root"}); err != nil {
			t.Fatal(err)
		}
	}
	reply, err := s.Comments.Add(comment.NewComment{ItemID: 2, ThreadID: 2, Body: "  返信\n続き "})
	if err != nil || reply.Body != "返信\n続き" || reply.CreatedAt == "" {
		t.Fatal(reply, err)
	}
	for _, bad := range []comment.NewComment{{ItemID: 4, ThreadID: 0, Body: "view"}, {ItemID: 99, ThreadID: 0, Body: "missing"}, {ItemID: 1, ThreadID: 2, Body: "other item"}, {ItemID: 2, ThreadID: 99, Body: "missing thread"}, {ItemID: 2, ThreadID: reply.ID, Body: "nested"}, {ItemID: 1, ThreadID: 0, Body: "　\n"}} {
		if _, err := s.Comments.Add(bad); err == nil {
			t.Fatal(bad)
		}
	}
	if _, err := s.Items.Archive(item.Archive{ID: 2, Archived: true}); err != nil {
		t.Fatal(err)
	}
	s.Close()
	s, err = openTest(path)
	if err != nil {
		t.Fatal(err)
	}
	got, err := s.Comments.List(comment.CommentTarget{ItemID: 2})
	if err != nil || len(got.Comments) != 2 || got.Comments[0].ThreadID != 0 || got.Comments[1] != reply {
		t.Fatal(got, err)
	}
	if err := s.resetDemo(demoYAML); err != nil {
		t.Fatal(err)
	}
	got, err = s.Comments.List(comment.CommentTarget{ItemID: 2})
	if err != nil || len(got.Comments) < 2 || got.Comments[0].Body == "root" || got.Comments[1].ThreadID != got.Comments[0].ID {
		t.Fatal(got, err)
	}
}
