package item

import (
	"encoding/json"
	"slices"

	"github.com/s4na/kifu/internal/activity"
	"github.com/s4na/kifu/internal/issue"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

// Compare editable values inside the write transaction. Only the latest undo slot keeps prior values.
func snapshot(tx sqlite.Tx, id int64) (map[string]string, error) {
	if id == 0 || tx.Source == "" {
		return nil, nil
	}
	var raw string
	err := tx.QueryRow(`SELECT json_object('completed_at',coalesce(completed_at,''),'title',title,'parent_id',cast(parent_id as text),'status',status,'due',due,
 'recurrence',recurrence,'resume_date',resume_date,'release_date',release_date,'related_urls',related_urls,'planned_start',planned_start,'planned_end',planned_end,'body',body,'assignments',assignments,'todos',todos,'query',query,'mode',mode,
 'tags',coalesce((SELECT group_concat(tag,' ' ORDER BY tag) FROM issue_tags WHERE issue_id=items.id),''))
 FROM items WHERE id=?`, id).Scan(&raw)
	if err != nil {
		return nil, sqlite.UpdateError(err)
	}
	var fields map[string]string
	err = json.Unmarshal([]byte(raw), &fields)
	return fields, err
}

// TODOs have no IDs. Compare counts by title so reordering and renaming
// completed entries alone do not look like new completions.
func completedTodo(before, after string) bool {
	var old, next []issue.Todo
	if json.Unmarshal([]byte(before), &old) != nil || json.Unmarshal([]byte(after), &next) != nil {
		return false
	}
	delta := make(map[issue.Todo]int)
	completed := 0
	for _, t := range old {
		delta[t]--
		if t.Done {
			completed--
		}
	}
	for _, t := range next {
		delta[t]++
		if t.Done {
			completed++
		}
	}
	if completed > 0 {
		return true
	}
	// A single edit may also reopen or remove another completed TODO.
	for t, n := range delta {
		if t.Done && n > 0 && delta[issue.Todo{Title: t.Title}] < 0 {
			return true
		}
	}
	return false
}

func (s Service) changed(tx sqlite.Tx, id int64, before map[string]string, assignments []issue.Assignment) error {
	a := activity.Activity{ItemID: id, Action: "create"}
	if before != nil {
		after, err := snapshot(tx, id)
		if err != nil {
			return err
		}
		a.Action = "edit"
		for key, v := range after {
			if key != "completed_at" && before[key] != v {
				a.Fields = append(a.Fields, key)
			}
		}
		if len(a.Fields) == 0 {
			return nil
		}
		if before["todos"] != after["todos"] && completedTodo(before["todos"], after["todos"]) {
			a.Fields = append(a.Fields, "todo_completed")
		}
		slices.Sort(a.Fields)
		if before["status"] != after["status"] {
			a.FromStatus = before["status"]
			a.ToStatus = after["status"]
		}
	}
	if before == nil || slices.Contains(a.Fields, "assignments") {
		if err := s.notifyAssignments(tx, id, assignments, before["assignments"]); err != nil {
			return err
		}
	}
	return reversible(tx, a, before)
}

func reversible(tx sqlite.Tx, a activity.Activity, before map[string]string) error {
	if tx.Source == "" {
		return nil
	}
	data, err := json.Marshal(before)
	if err != nil {
		return err
	}
	if err := recordChange(tx, a, a.Action == "archive"); err != nil {
		return err
	}
	_, err = tx.Exec(`INSERT OR REPLACE INTO item_undo(item_id,activity_id,version,previous)
 SELECT id,last_insert_rowid(),version,? FROM items WHERE id=?`, string(data), a.ItemID)
	return err
}
