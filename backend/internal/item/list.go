package item

import "errors"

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
