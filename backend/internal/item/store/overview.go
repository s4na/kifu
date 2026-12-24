package store

import "github.com/s4na/kifu/internal/item"

func (s Repository) Summaries() ([]item.Item, error) {
	q := search(item.Filter{Query: "archived:all"})
	q.Summary = true
	return s.list(q)
}

// Match the same filters as list without decoding the same items twice.
func (s Repository) IssueIDs(query string) ([]int64, error) {
	q := search(item.Filter{Kind: "issue", Query: query})
	where, args := s.predicates(q)
	rows, err := s.DB.Query("SELECT id,title FROM items"+where+" ORDER BY id", args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	ids := []int64{}
	for rows.Next() {
		var id int64
		var title string
		if err := rows.Scan(&id, &title); err != nil {
			return nil, err
		}
		if q.MatchesTitle(title) {
			ids = append(ids, id)
		}
	}
	return ids, rows.Err()
}
