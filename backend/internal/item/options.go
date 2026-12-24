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

type OptionQuery struct {
	Scope string `json:"scope" jsonschema:"all, initiative, project, issue, review, issue_parent or project_parent"`
	ID    int64  `json:"id,omitempty" jsonschema:"Exclude this subtree when choosing a parent issue"`
	Query string `json:"query"`
}

type ItemOption struct {
	ArchivedAt string `json:"archived_at,omitempty"`
	ID         int64  `json:"id"`
	Kind       string `json:"kind"`
	Title      string `json:"title"`
}

func (s Service) Parents(ctx context.Context, q ParentQuery) ([]ItemOption, error) {
	if (q.Kind != "issue" && q.Kind != "project") || q.ID < 0 {
		return nil, ErrInvalid
	}
	return s.Options(ctx, OptionQuery{Scope: q.Kind + "_parent", ID: q.ID, Query: q.Query})
}

func (s Service) Options(ctx context.Context, q OptionQuery) ([]ItemOption, error) {
	switch q.Scope {
	case "all", "initiative", "project", "issue", "review", "issue_parent", "project_parent":
	default:
		return nil, ErrInvalid
	}
	if q.ID < 0 {
		return nil, ErrInvalid
	}
	q.Query = strings.TrimSpace(q.Query)
	if q.Query == "" {
		return []ItemOption{}, nil
	}

	return s.stores.Navigation.Options(ctx, q)
}
