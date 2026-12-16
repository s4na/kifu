package search

import (
	"errors"
	"strings"

	"github.com/s4na/kifu/internal/persistence/sqlite"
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

type Service struct{ DB sqlite.DB }

func (s Service) Find(r SearchRequest) (SearchResults, error) {
	terms := strings.Fields(r.Query)
	if len(terms) == 0 || len(terms) > 32 || r.Offset < 0 {
		return SearchResults{}, errors.New("検索語を 1〜32 個指定してください")
	}

	// Literal substrings also find single Japanese characters and punctuation in identifiers.
	result := SearchResults{Hits: []Hit{}}
	q := `WITH docs(item_id,cid,rid,content) AS (
 SELECT id,0,0,title||char(10)||body||char(10)||
 coalesce((SELECT group_concat(tag,' ') FROM issue_tags WHERE issue_id=items.id),'')||char(10)||
 coalesce((SELECT group_concat(json_extract(value,'$.title'),' ') FROM json_each(items.todos)),'') FROM items
 UNION ALL SELECT item_id,id,0,body FROM comments
 UNION ALL SELECT issue_id,0,id,question||char(10)||body||char(10)||answer||char(10)||reason||char(10)||platform||' '||path||' '||
 CASE WHEN kind='approval' AND answer='approve' THEN '承認' WHEN kind='approval' AND answer='return' THEN '差し戻し' ELSE '' END FROM reviews
 ) SELECT i.id,i.kind,i.title,i.archived_at IS NOT NULL,cid,rid,
 substr(content,max(1,instr(lower(content),lower(?))-36),144)
 FROM docs JOIN items i ON i.id=item_id WHERE 1=1`
	args := []any{terms[0]}
	for _, term := range terms {
		q += " AND instr(lower(content),lower(?))>0"
		args = append(args, term)
	}
	q += " ORDER BY i.archived_at IS NOT NULL,i.id DESC,cid DESC,rid DESC LIMIT 31 OFFSET ?"
	rows, err := s.DB.Query(q, append(args, r.Offset)...)
	if err != nil {
		return result, err
	}
	defer rows.Close()
	for rows.Next() {
		if len(result.Hits) == 30 {
			result.Next = r.Offset + 30
			break
		}
		var hit Hit
		if err := rows.Scan(&hit.ItemID, &hit.Kind, &hit.Title, &hit.Archived, &hit.CommentID, &hit.ReviewID, &hit.Snippet); err != nil {
			return result, err
		}
		hit.Snippet = strings.Join(strings.Fields(hit.Snippet), " ")
		result.Hits = append(result.Hits, hit)
	}
	return result, rows.Err()
}
