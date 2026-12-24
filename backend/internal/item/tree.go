package item

import "github.com/s4na/kifu/internal/issue"

// TreeRow contains just the fields needed to display the hierarchy.
type TreeRow struct {
	ID, Parent          int64
	Kind, Title, Status string
	Archived            bool
	Todos               []issue.Todo
}
