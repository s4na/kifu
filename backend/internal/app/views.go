package app

import "github.com/s4na/kifu/internal/domain/item"

type SavedView struct {
	ID int64 `json:"id"`
}

type ViewResult struct {
	View  item.Item   `json:"view"`
	Items []item.Item `json:"items"`
}

func (s Services) RunView(req SavedView) (ViewResult, error) {
	view, err := s.Items.Get("view", req.ID)
	if err != nil {
		return ViewResult{}, err
	}
	rows, err := s.Items.List(item.Filter{Kind: "issue", Query: view.Query})
	return ViewResult{View: view, Items: rows}, err
}
