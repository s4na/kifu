package store

import (
	"path/filepath"
	"testing"

	"github.com/s4na/kifu/internal/item"
)

func TestComments(t *testing.T) {
	path := filepath.Join(t.TempDir(), "test.db")
	s, err := Open(path)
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
		if _, err := s.Comments.Add(NewComment{id, 0, "root"}); err != nil {
			t.Fatal(err)
		}
	}
	reply, err := s.Comments.Add(NewComment{2, 2, "  返信\n続き "})
	if err != nil || reply.Body != "返信\n続き" || reply.CreatedAt == "" {
		t.Fatal(reply, err)
	}
	for _, bad := range []NewComment{{4, 0, "view"}, {99, 0, "missing"}, {1, 2, "other item"}, {2, 99, "missing thread"}, {2, reply.ID, "nested"}, {1, 0, "　\n"}} {
		if _, err := s.Comments.Add(bad); err == nil {
			t.Fatal(bad)
		}
	}
	if _, err := s.Items.Archive(item.Archive{ID: 2, Archived: true}); err != nil {
		t.Fatal(err)
	}
	s.Close()
	s, err = Open(path)
	if err != nil {
		t.Fatal(err)
	}
	got, err := s.Comments.List(CommentTarget{2})
	if err != nil || len(got.Comments) != 2 || got.Comments[0].ThreadID != 0 || got.Comments[1] != reply {
		t.Fatal(got, err)
	}
	if err := s.resetDemo(demoYAML); err != nil {
		t.Fatal(err)
	}
	got, err = s.Comments.List(CommentTarget{2})
	if err != nil || len(got.Comments) != 1 || got.Comments[0].Body == "root" {
		t.Fatal(got, err)
	}
}
