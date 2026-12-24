package item

import "github.com/s4na/kifu/internal/issue"

// TreeRow contains just the fields needed to display the hierarchy.
type TreeRow struct {
	ID, Parent          int64
	Kind, Title, Status string
	Archived            bool
	Todos               []issue.Todo
}

func (s Service) TreeRows(kind string, id int64) ([]TreeRow, error) {
	return s.stores.Read.TreeRows(kind, id)
}
