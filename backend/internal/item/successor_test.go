package item

import (
	"testing"

	"github.com/s4na/kifu/internal/issue"
)

func TestSuccessorKeepsCompletedWorkOnOriginal(t *testing.T) {
	original := Item{
		ID: 42, Status: "done", CompletedAt: "2028-02-28T12:00:00Z",
		Assignments: []issue.Assignment{{User: "a", ActualHours: 2}},
		Todos:       []issue.Todo{{Title: "確認", Done: true}},
	}
	next := original.Successor("2028-02-29")
	if next.ID != 0 || next.Status != "todo" || next.Due != "2028-02-29" || next.CreatedAt != original.CompletedAt ||
		next.Assignments[0].ActualHours != 0 || next.Todos[0].Done {
		t.Fatalf("unexpected successor: %+v", next)
	}
	if original.Assignments[0].ActualHours != 2 || !original.Todos[0].Done {
		t.Fatal("creating a successor changed the completed issue")
	}
}
