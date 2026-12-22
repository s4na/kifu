// Package activity exposes the committed change history.
package activity

import "github.com/s4na/kifu/internal/persistence/sqlite"

type ActivityFilter struct {
	ItemID int64  `json:"item_id,omitempty"`
	Before int64  `json:"before,omitempty" jsonschema:"Exclusive activity ID cursor for older records."`
	Source string `json:"source,omitempty" jsonschema:"web, cli or mcp. Omit for all."`
}

type Activity struct {
	Reason     string   `json:"reason,omitempty"`
	ActorID    string   `json:"actor_id,omitempty"`
	CanUndo    bool     `json:"can_undo,omitempty"`
	ID         int64    `json:"id"`
	CreatedAt  string   `json:"created_at"`
	Source     string   `json:"source"`
	Action     string   `json:"action"`
	ItemID     int64    `json:"item_id,omitempty"`
	Kind       string   `json:"kind"`
	Title      string   `json:"title"`
	RelatedID  int64    `json:"related_id,omitempty" jsonschema:"Review or comment ID, or one-based TODO position for check and uncheck."`
	Fields     []string `json:"fields,omitempty"`
	FromStatus string   `json:"from_status,omitempty"`
	ToStatus   string   `json:"to_status,omitempty"`
}

type ActivityList struct {
	Activities []Activity `json:"activities"`
	Next       int64      `json:"next,omitempty"`
}

type Service struct{ DB sqlite.DB }
