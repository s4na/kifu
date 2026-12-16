package search

import (
	"errors"
	"strings"
)

type SearchRequest struct {
	Query  string `json:"query" jsonschema:"Space-separated words. All must appear in the same item, comment or review."`
	Offset int    `json:"offset,omitempty"`
}
type Hit struct {
	ItemID    int64  `json:"item_id"`
	Title     string `json:"title"`
	Kind      string `json:"kind"`
	Archived  bool   `json:"archived"`
	CommentID int64  `json:"comment_id,omitempty"`
	ReviewID  int64  `json:"review_id,omitempty"`
	Snippet   string `json:"snippet"`
}
type SearchResults struct {
	Hits []Hit `json:"hits"`
	Next int   `json:"next,omitempty"`
}
type Repository interface {
	Search([]string, int) (SearchResults, error)
}
type Service struct{ Repo Repository }

func (s Service) Find(r SearchRequest) (SearchResults, error) {
	terms := strings.Fields(r.Query)
	if len(terms) == 0 || len(terms) > 32 || r.Offset < 0 {
		return SearchResults{}, errors.New("検索語を 1〜32 個指定してください")
	}
	return s.Repo.Search(terms, r.Offset)
}
