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

func (s Service) Summaries() ([]Item, error) {
	q := search(Filter{Query: "archived:all"})
	q.Summary = true
	return s.Repo.ListItems(q)
}

func (s Service) IssueIDs(query string) ([]int64, error) {
	return s.Repo.MatchingIDs(search(Filter{Kind: "issue", Query: query}))
}

func (s Service) Overview(f OverviewFilter) (Overview, error) {
	items, err := s.Summaries()
	if err != nil {
		return Overview{}, err
	}
	out := Overview{Items: items, Issues: []int64{}}
	if f.Query != nil {
		out.Issues, err = s.IssueIDs(*f.Query)
	}
	return out, err
}
