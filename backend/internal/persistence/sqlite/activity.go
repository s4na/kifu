package sqlite

import (
	"encoding/json"
	"slices"
	"strings"
	"time"

	"github.com/s4na/kifu/internal/domain/activity"
	"github.com/s4na/kifu/internal/domain/issue"
)

func (s DB) WithSource(source string) DB { s.source = source; return s }

func (tx writer) record(a activity.Activity) error {
	// Demo fixtures are loaded outside user operations.
	if tx.source == "" {
		return nil
	}
	if a.ItemID != 0 {
		if err := tx.QueryRow("SELECT kind,title FROM items WHERE id=?", a.ItemID).Scan(&a.Kind, &a.Title); err != nil {
			return err
		}
	}
	_, err := tx.Exec(`INSERT INTO activity(actor_id,created_at,source,action,item_id,kind,title,related_id,fields,from_status,to_status)
 VALUES(?,?,?,?,?,?,?,?,?,?,?)`, tx.actor, time.Now().UTC().Format(time.RFC3339Nano), tx.source, a.Action, a.ItemID, a.Kind, a.Title, a.RelatedID, strings.Join(a.Fields, ","), a.FromStatus, a.ToStatus)
	return err
}

// Compare editable values inside the write transaction. Only the latest undo slot keeps prior values.
func (tx writer) snapshot(id int64) (map[string]string, error) {
	if id == 0 || tx.source == "" {
		return nil, nil
	}
	var raw string
	err := tx.QueryRow(`SELECT json_object('completed_at',coalesce(completed_at,''),'title',title,'parent_id',cast(parent_id as text),'status',status,'due',due,
 'priority',priority,'recurrence',recurrence,'resume_date',resume_date,'release_date',release_date,'related_urls',related_urls,'planned_start',planned_start,'planned_end',planned_end,'body',body,'assignments',assignments,'todos',todos,'query',query,'mode',mode,
 'tags',coalesce((SELECT group_concat(tag,' ' ORDER BY tag) FROM issue_tags WHERE issue_id=items.id),''))
 FROM items WHERE id=?`, id).Scan(&raw)
	if err != nil {
		return nil, updateError(err)
	}
	var fields map[string]string
	err = json.Unmarshal([]byte(raw), &fields)
	return fields, err
}

func (tx writer) changed(id int64, before map[string]string, assignments []issue.Assignment) error {
	a := activity.Activity{ItemID: id, Action: "create"}
	if before != nil {
		after, err := tx.snapshot(id)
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
		slices.Sort(a.Fields)
		if before["status"] != after["status"] {
			a.FromStatus = before["status"]
			a.ToStatus = after["status"]
		}
	}
	if before == nil || slices.Contains(a.Fields, "assignments") {
		if err := tx.notifyAssignments(id, assignments, before["assignments"]); err != nil {
			return err
		}
	}
	return tx.reversible(a, before)
}

func (s DB) ListActivity(f activity.ActivityFilter) (activity.ActivityList, error) {
	out := activity.ActivityList{Activities: []activity.Activity{}}
	q := `SELECT id,actor_id,created_at,source,action,item_id,kind,title,related_id,fields,from_status,to_status,
 EXISTS(SELECT 1 FROM item_undo u JOIN items i ON i.id=u.item_id AND u.version=i.version WHERE u.activity_id=activity.id) FROM activity WHERE 1=1`
	var args []any
	if f.ItemID != 0 {
		q += " AND item_id=?"
		args = append(args, f.ItemID)
	}
	if f.Source != "" {
		q += " AND source=?"
		args = append(args, f.Source)
	}
	if f.Before != 0 {
		q += " AND id<?"
		args = append(args, f.Before)
	}
	rows, err := s.db.Query(q+" ORDER BY id DESC LIMIT 51", args...)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		if len(out.Activities) == 50 {
			out.Next = out.Activities[49].ID
			break
		}
		var a activity.Activity
		var fields string
		if err := rows.Scan(&a.ID, &a.ActorID, &a.CreatedAt, &a.Source, &a.Action, &a.ItemID, &a.Kind, &a.Title, &a.RelatedID, &fields, &a.FromStatus, &a.ToStatus, &a.CanUndo); err != nil {
			return out, err
		}
		if fields != "" {
			a.Fields = strings.Split(fields, ",")
		}
		out.Activities = append(out.Activities, a)
	}
	return out, rows.Err()
}
