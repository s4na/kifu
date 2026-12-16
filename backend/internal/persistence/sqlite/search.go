package sqlite

import (
	"strings"

	"github.com/s4na/kifu/internal/domain/search"
)

// Literal substrings also find single Japanese characters and punctuation in identifiers.
func (s DB) Search(terms []string, offset int) (search.SearchResults, error) {
	result := search.SearchResults{Hits: []search.Hit{}}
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
	rows, err := s.db.Query(q, append(args, offset)...)
	if err != nil {
		return result, err
	}
	defer rows.Close()
	for rows.Next() {
		if len(result.Hits) == 30 {
			result.Next = offset + 30
			break
		}
		var hit search.Hit
		if err := rows.Scan(&hit.ItemID, &hit.Kind, &hit.Title, &hit.Archived, &hit.CommentID, &hit.ReviewID, &hit.Snippet); err != nil {
			return result, err
		}
		hit.Snippet = strings.Join(strings.Fields(hit.Snippet), " ")
		result.Hits = append(result.Hits, hit)
	}
	return result, rows.Err()
}
