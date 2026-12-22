package item

import (
	"github.com/s4na/kifu/internal/directory"
	"github.com/s4na/kifu/internal/issue"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

type Service struct {
	DB        sqlite.DB
	Users     []string
	Directory directory.Directory
	Members   map[string][]string
}

type Item struct {
	Recurrence    string             `json:"recurrence,omitempty" jsonschema:"Optional issue recurrence: daily, weekdays, business, weekly, monthly, yearly or empty. Requires due. Examples: monthly;business=-1 or yearly;month=4;day=1;adjust=next. Preview with preview_recurrence."`
	ResumeDate    string             `json:"resume_date,omitempty" yaml:"resume_date" jsonschema:"Optional planned date to resume an issue YYYY-MM-DD or empty. Does not change status."`
	ReleaseDate   string             `json:"release_date,omitempty" yaml:"release_date" jsonschema:"Issue release date YYYY-MM-DD or empty"`
	RelatedURLs   []string           `json:"related_urls,omitempty" yaml:"related_urls" jsonschema:"Issue HTTP or HTTPS links. Send an empty array to clear."`
	Assignments   []issue.Assignment `json:"assignments,omitempty" jsonschema:"Issue assignees and actual hours worked. Omit to preserve or send an empty array to clear."`
	PlannedStart  string             `yaml:"planned_start" json:"planned_start,omitempty" jsonschema:"First planned day YYYY-MM-DD. Set or clear both planned dates together."`
	PlannedEnd    string             `yaml:"planned_end" json:"planned_end,omitempty" jsonschema:"Last planned day inclusive YYYY-MM-DD"`
	Body          string             `json:"body,omitempty" jsonschema:"Issue Markdown with local images and Mermaid code blocks"`
	Todos         []issue.Todo       `json:"todos,omitempty" jsonschema:"Ordered issue checklist, independent of status and subissues"`
	ProjectTitle  string             `json:"project_title,omitempty" yaml:"-" jsonschema:"Read-only project name for kanban issues, including nested issues."`
	BoardOrder    int                `json:"board_order,omitempty" jsonschema:"Read-only kanban position"`
	ID            int64              `json:"id,omitempty"`
	Version       int64              `json:"version,omitempty" jsonschema:"Required for updates. Pass the version read with this item. Omit for creates."`
	Kind          string             `json:"kind" jsonschema:"initiative, project, issue or view"`
	Title         string             `json:"title"`
	Parent        int64              `yaml:"parent_id" json:"parent_id,omitempty" jsonschema:"Project belongs to initiative. Issue belongs to project or issue. 0 for root."`
	Tags          []string           `json:"tags,omitempty" jsonschema:"Issue tags without whitespace or commas"`
	Status        string             `json:"status,omitempty" jsonschema:"backlog, todo, in_progress, waiting or done"`
	Due           string             `json:"due,omitempty" jsonschema:"YYYY-MM-DD or empty"`
	Mode          string             `json:"mode,omitempty" jsonschema:"list, kanban, schedule or gantt for views"`
	Query         string             `json:"query,omitempty" jsonschema:"Space separated title terms, status:todo, tag:design, assignee:ID, memberof:ID, under:ID, due:YYYY-MM-DD, archived:true for views"`
	UpdatedAt     string             `json:"updated_at,omitempty" yaml:"-" jsonschema:"Read-only last item change in UTC"`
	CreatedAt     string             `json:"created_at,omitempty" jsonschema:"Read-only issue creation timestamp in UTC"`
	CompletedAt   string             `yaml:"completed_at" json:"completed_at,omitempty" jsonschema:"Read-only issue completion timestamp in UTC"`
	ArchiveReason string             `json:"archive_reason,omitempty"`
	Effort        []issue.Assignment `json:"effort,omitempty" jsonschema:"Read-only hours per contributor, using logs when available."`
	Archived      string             `json:"archived_at,omitempty"`
}
