// Package review records a human decision on an immutable issue request.
package review

import "github.com/s4na/kifu/internal/persistence/sqlite"

type Service struct {
	DB        sqlite.DB
	Platforms Platforms
}

type NewReview struct {
	Platform   string   `json:"platform,omitempty" jsonschema:"Platform ID from get_config.review_platforms when known. Omit both platform and path if unknown."`
	Path       string   `json:"path,omitempty" jsonschema:"Relative path following the configured platform rule. A supported HTTPS URL also supplies platform."`
	IssueID    int64    `json:"issue_id" yaml:"issue_id"`
	Question   string   `json:"question"`
	Body       string   `json:"body,omitempty" jsonschema:"Supporting material for the human reviewer."`
	Format     string   `json:"format,omitempty" jsonschema:"text (default) or static html"`
	Kind       string   `json:"kind,omitempty" jsonschema:"approval (default), choice or text"`
	Options    []string `json:"options,omitempty" jsonschema:"Distinct choices for kind=choice only."`
	PreviousID int64    `json:"previous_id,omitempty" yaml:"previous_id" jsonschema:"Answered review on this issue to follow up. One successor per review."`
}

type Review struct {
	NextID int64 `json:"next_id,omitempty" jsonschema:"Follow-up review ID when present."`
	NewReview
	ID         int64  `json:"id"`
	CreatedAt  string `json:"created_at"`
	Answer     string `json:"answer,omitempty"`
	Reason     string `json:"reason,omitempty"`
	AnsweredAt string `json:"answered_at,omitempty"`
}
