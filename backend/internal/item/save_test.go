package item_test

import (
	"testing"
	"time"

	"github.com/s4na/kifu/internal/issue"
	"github.com/s4na/kifu/internal/item"
)

type savedState struct {
	parents  map[int64]int64
	previous issue.State
}

func (s savedState) Parent(id int64) (item.ParentState, error) {
	return item.ParentState{Kind: "issue", Parent: s.parents[id]}, nil
}
func (s savedState) Issue(int64) (issue.State, error) { return s.previous, nil }

func TestPrepareSaveRejectsCycles(t *testing.T) {
	for _, parents := range []map[int64]int64{{2: 1}, {2: 3, 3: 2}} {
		draft := item.Item{ID: 1, Kind: "issue", Title: "更新", Parent: 2}
		for _, restore := range []bool{false, true} {
			_, err := item.PrepareSave(draft, savedState{parents: parents}, time.Time{}, item.SaveOptions{Restore: restore})
			if err == nil {
				t.Fatal("accepted cycle", parents, restore)
			}
		}
	}
}

func TestPrepareSaveKeepsHistoricalAssignmentsAndCompletion(t *testing.T) {
	state := savedState{previous: issue.State{Status: "done", CompletedAt: "2026-01-01T00:00:00Z", Assignments: []issue.Assignment{{User: "former"}}}}
	draft := item.Item{ID: 1, Kind: "issue", Title: "更新", Status: "done"}
	options := item.SaveOptions{Users: []string{"current"}}
	got, err := item.PrepareSave(draft, state, time.Now(), options)
	if err != nil || len(got.Assignments) != 1 || got.Assignments[0].User != "former" || got.CompletedAt != state.previous.CompletedAt {
		t.Fatal(got, err)
	}
	draft.Assignments = []issue.Assignment{{User: "unknown"}}
	if _, err := item.PrepareSave(draft, state, time.Now(), options); err == nil {
		t.Fatal("accepted a new unregistered assignee")
	}
}
