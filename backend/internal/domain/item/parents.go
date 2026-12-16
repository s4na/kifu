package item

import (
	"context"
	"strings"
)

type ParentQuery struct {
	Kind  string `json:"kind" jsonschema:"Kind of the child being edited (issue or project)"`
	ID    int64  `json:"id,omitempty" jsonschema:"Child ID to exclude along with its descendants"`
	Query string `json:"query"`
}

type ParentOption struct {
	ID    int64  `json:"id"`
	Kind  string `json:"kind"`
	Title string `json:"title"`
}

func (s Service) Parents(ctx context.Context, q ParentQuery) ([]ParentOption, error) {
	if (q.Kind != "issue" && q.Kind != "project") || q.ID < 0 {
		return nil, ErrInvalid
	}
	q.Query = strings.TrimSpace(q.Query)
	if q.Query == "" {
		return []ParentOption{}, nil
	}
	return s.Repo.FindParents(ctx, q)
}
