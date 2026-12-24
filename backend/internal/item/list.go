package item

import "errors"

type ReadStore interface {
	List(f Filter) ([]Item, error)
	ListView(mode, query string) ([]Item, error)
	IssueIDs(query string) ([]int64, error)
	Summaries() ([]Item, error)
	TreeRows(kind string, id int64) ([]TreeRow, error)
}

type Filter struct {
	Kind  string `json:"kind,omitempty"`
	ID    int64  `json:"id,omitempty"`
	Query string `json:"query,omitempty" jsonschema:"Space separated title terms, status:todo, tag:design, assignee:ID, memberof:ID, under:ID, due:YYYY-MM-DD, archived:true or archived:all. Default active."`
}

// Get also finds archived items, but never treats a missing ID as a list request.
func (s Service) Get(kind string, id int64) (Item, error) {
	if id <= 0 {
		return Item{}, ErrInvalid
	}
	rows, err := s.List(Filter{Kind: kind, ID: id, Query: "archived:all"})
	if err != nil {
		return Item{}, err
	}
	if len(rows) != 1 {
		return Item{}, errors.New("指定した種類と ID の項目が見つかりません")
	}
	return rows[0], nil
}

func (s Service) List(f Filter) ([]Item, error) { return s.stores.Read.List(f) }

func (s Service) ListView(mode, query string) ([]Item, error) {
	return s.stores.Read.ListView(mode, query)
}
