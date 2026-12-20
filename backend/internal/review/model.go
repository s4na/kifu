// Package review records a human decision on an immutable issue request.
package review

import (
	"github.com/s4na/kifu/internal/directory"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

type Choice struct {
	Label       string `json:"label"`
	Description string `json:"description"`
	Instruction string `json:"instruction"`
	Recommended bool   `json:"recommended,omitempty"`
}

type Message struct {
	Intent string `json:"intent"`
	Label  string `json:"label"`
	Text   string `json:"text"`
	At     string `json:"at"`
	Actor  string `json:"actor,omitempty"`
}

type NewReview struct {
	Choices    []Choice `json:"choices,omitempty" jsonschema:"Actionable alternatives with explanations and exact instructions. Omit options."`
	ReviewerID string   `json:"reviewer_id,omitempty" yaml:"reviewer_id" jsonschema:"Only this user can answer when a directory ID is provided."`
	Platform   string   `json:"platform,omitempty" jsonschema:"Platform ID from get_config.review_platforms when known. Omit both platform and path if unknown."`
	Path       string   `json:"path,omitempty" jsonschema:"Relative path following the configured platform rule. A supported HTTPS URL also supplies platform."`
	IssueID    int64    `json:"issue_id" yaml:"issue_id"`
	Question   string   `json:"question"`
	Body       string   `json:"body,omitempty" jsonschema:"Supporting material for the human reviewer."`
	Format     string   `json:"format,omitempty" jsonschema:"text (default), static html or ui (newline-delimited JSON blocks; e.g. {\"type\":\"text\",\"text\":\"比較\"})"`
	Kind       string   `json:"kind,omitempty" jsonschema:"approval (default), choice or text"`
	Options    []string `json:"options,omitempty" jsonschema:"Distinct choices for kind=choice only."`
	PreviousID int64    `json:"previous_id,omitempty" yaml:"previous_id" jsonschema:"Answered review on this issue to follow up. One successor per review."`
}

type Review struct {
	Messages    []Message `json:"messages,omitempty"`
	WaitKey     string    `json:"wait_key,omitempty"`
	Guidance    string    `json:"guidance,omitempty"`
	RequesterID string    `json:"requester_id,omitempty"`
	AnswererID  string    `json:"answerer_id,omitempty"`
	NextID      int64     `json:"next_id,omitempty" jsonschema:"Follow-up review ID when present."`
	NewReview
	ID         int64  `json:"id"`
	CreatedAt  string `json:"created_at"`
	Answer     string `json:"answer,omitempty"`
	Reason     string `json:"reason,omitempty"`
	AnsweredAt string `json:"answered_at,omitempty"`
}

type AnswerReview struct {
	Intent    string `json:"intent,omitempty"`
	CreatedAt string `json:"created_at,omitempty"`
	ID        int64  `json:"id"`
	Answer    string `json:"answer" jsonschema:"approve or return for approval, exact option for choice, otherwise free text."`
	Reason    string `json:"reason,omitempty"`
}

type ReviewFilter struct {
	Mine    bool   `json:"mine,omitzero" jsonschema:"Only requests addressed to the current user."`
	Query   string `json:"query,omitempty" jsonschema:"Space separated keywords, platform:github, path:owner/repo, state:answered, answered:YYYY-MM (UTC). Searches default to all states."`
	ID      int64  `json:"id,omitempty"`
	IssueID int64  `json:"issue_id,omitempty"`
	State   string `json:"state,omitempty" jsonschema:"pending (default), answered or all"`
}

type ReviewList struct {
	Reviews []Review `json:"reviews"`
}

type PendingCount struct {
	IssueID int64 `json:"issue_id"`
	Count   int   `json:"count"`
}

type Service struct {
	RequireReviewer bool
	DB              sqlite.DB
	Directory       directory.Directory
	Platforms       Platforms
}
