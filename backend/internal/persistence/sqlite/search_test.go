package sqlite

import (
	"path/filepath"
	"testing"

	"github.com/s4na/kifu/internal/domain/comment"
	"github.com/s4na/kifu/internal/domain/issue"
	"github.com/s4na/kifu/internal/domain/item"
	"github.com/s4na/kifu/internal/domain/review"
	"github.com/s4na/kifu/internal/domain/search"
)

func TestSearchText(t *testing.T) {
	db, err := openTest(filepath.Join(t.TempDir(), "search.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	i, err := db.Items.Save(item.Item{Kind: "issue", Title: "検索", Tags: []string{"読書"}, Todos: []issue.Todo{{Title: "図書館"}}, Body: "100% OK"})
	if err != nil {
		t.Fatal(err)
	}
	c, err := db.Comments.Add(comment.NewComment{ItemID: i.ID, Body: "質問の返信"})
	if err != nil {
		t.Fatal(err)
	}
	r, err := db.Reviews.Create(review.NewReview{IssueID: i.ID, Question: "質問"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.Reviews.Answer(review.AnswerReview{ID: r.ID, Answer: "approve", Reason: "合意済み"}); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Items.Archive(item.Archive{ID: i.ID, Archived: true}); err != nil {
		t.Fatal(err)
	}
	for _, q := range []struct {
		query           string
		comment, review int64
	}{{"図 読書 % ok", 0, 0}, {"返信", c.ID, 0}, {"承認 合意", 0, r.ID}} {
		result, err := db.Services.Search.Find(search.SearchRequest{Query: q.query})
		if err != nil || len(result.Hits) != 1 || result.Hits[0].CommentID != q.comment || result.Hits[0].ReviewID != q.review || !result.Hits[0].Archived {
			t.Fatal(q, result, err)
		}
	}
}
