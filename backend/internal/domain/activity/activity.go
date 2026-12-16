// Package activity exposes the committed change history.
package activity

import "errors"

type ActivityFilter struct {
	ItemID int64  `json:"item_id,omitempty"`
	Before int64  `json:"before,omitempty" jsonschema:"Exclusive activity ID cursor for older records."`
	Source string `json:"source,omitempty" jsonschema:"web, cli or mcp. Omit for all."`
}
type UndoRequest struct {
	ID int64 `json:"id"`
}
type Activity struct {
	ActorID    string   `json:"actor_id,omitempty"`
	CanUndo    bool     `json:"can_undo,omitempty"`
	ID         int64    `json:"id"`
	CreatedAt  string   `json:"created_at"`
	Source     string   `json:"source"`
	Action     string   `json:"action"`
	ItemID     int64    `json:"item_id,omitempty"`
	Kind       string   `json:"kind"`
	Title      string   `json:"title"`
	RelatedID  int64    `json:"related_id,omitempty" jsonschema:"Review or comment ID, or one-based Todo position for check and uncheck."`
	Fields     []string `json:"fields,omitempty"`
	FromStatus string   `json:"from_status,omitempty"`
	ToStatus   string   `json:"to_status,omitempty"`
}
type ActivityList struct {
	Activities []Activity `json:"activities"`
	Next       int64      `json:"next,omitempty"`
}
type Repository interface {
	Undo(UndoRequest) (UndoRequest, error)
	ListActivity(ActivityFilter) (ActivityList, error)
}
type Service struct{ Repo Repository }

func (s Service) List(f ActivityFilter) (ActivityList, error) {
	if f.Before < 0 || f.ItemID < 0 || (f.Source != "" && f.Source != "web" && f.Source != "cli" && f.Source != "mcp") {
		return ActivityList{}, errors.New("操作元または履歴の ID を確認してください")
	}
	return s.Repo.ListActivity(f)
}

func (s Service) Undo(req UndoRequest) (UndoRequest, error) { return s.Repo.Undo(req) }
