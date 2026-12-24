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

func (s Service) Overview(f OverviewFilter) (Overview, error) {
	items, err := s.stores.Read.Summaries()
	if err != nil {
		return Overview{}, err
	}
	out := Overview{Items: items, Issues: []int64{}}
	if f.Query != nil {
		out.Issues, err = s.IssueIDs(*f.Query)
	}
	return out, err
}

func (s Service) IssueIDs(query string) ([]int64, error) { return s.stores.Read.IssueIDs(query) }
