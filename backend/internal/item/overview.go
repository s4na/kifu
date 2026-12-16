package item

// A nil query skips issue matching for the dashboard and initiative pages.
// An empty query selects all active issues.
type OverviewFilter struct {
	Query *string `json:"query,omitempty"`
}

type Overview struct {
	Items  []Item  `json:"items"`
	Issues []int64 `json:"issues"`
}

func (s Service) summaries() ([]Item, error) {
	q := search(Filter{Query: "archived:all"})
	q.Summary = true
	return s.list(q)
}

// Match the same filters as list without decoding the same items twice.
func (s Service) IssueIDs(query string) ([]int64, error) {
	q := search(Filter{Kind: "issue", Query: query})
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

func (s Service) Overview(f OverviewFilter) (Overview, error) {
	items, err := s.summaries()
	if err != nil {
		return Overview{}, err
	}
	out := Overview{Items: items, Issues: []int64{}}
	if f.Query != nil {
		out.Issues, err = s.IssueIDs(*f.Query)
	}
	return out, err
}
