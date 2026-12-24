package item_test

import (
	"github.com/s4na/kifu/internal/item"
	"testing"
	"time"
)

func TestUndoPlan(t *testing.T) {
	now := time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)
	current := item.Item{ID: 3, Kind: "issue", Status: "todo"}
	for _, tc := range []struct {
		action, archived string
		entered          bool
	}{
		{"create", "2026-01-02T03:04:05Z", true}, {"archive", "", false}, {"restore", "previous", true},
	} {
		old := map[string]string{}
		if tc.action == "restore" {
			old["archived_at"] = "previous"
		}
		plan, err := item.PrepareUndo(current, tc.action, old, now)
		if err != nil || !plan.ArchiveOnly || plan.EnteredArchive != tc.entered || plan.Item.Archived != tc.archived {
			t.Fatal(tc.action, plan, err)
		}
	}
	old := map[string]string{"parent_id": "2", "position": "0", "status": "done", "completed_at": "original", "todos": "[]"}
	plan, err := item.PrepareUndo(current, "edit", old, now)
	if err != nil || plan.Item.Parent != 2 || plan.Position == nil || *plan.Position != 0 || plan.FromStatus != "todo" || plan.ToStatus != "done" || plan.Item.CompletedAt != "original" {
		t.Fatal(plan, err)
	}
	old["position"] = "-1"
	if _, err := item.PrepareUndo(current, "edit", old, now); err == nil {
		t.Fatal("negative position accepted")
	}
}
