package activity

import (
	"errors"
	"strings"
)

func (s Service) List(f ActivityFilter) (ActivityList, error) {
	if f.Before < 0 || f.ItemID < 0 || (f.Source != "" && f.Source != "web" && f.Source != "cli" && f.Source != "mcp") {
		return ActivityList{}, errors.New("操作元または履歴の ID を確認してください")
	}
	out := ActivityList{Activities: []Activity{}}
	q := `SELECT id,actor_id,created_at,source,action,item_id,kind,title,related_id,fields,from_status,to_status,reason,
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
	rows, err := s.DB.Query(q+" ORDER BY id DESC LIMIT 51", args...)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		if len(out.Activities) == 50 {
			out.Next = out.Activities[49].ID
			break
		}
		var a Activity
		var fields string
		if err := rows.Scan(&a.ID, &a.ActorID, &a.CreatedAt, &a.Source, &a.Action, &a.ItemID, &a.Kind, &a.Title, &a.RelatedID, &fields, &a.FromStatus, &a.ToStatus, &a.Reason, &a.CanUndo); err != nil {
			return out, err
		}
		if fields != "" {
			a.Fields = strings.Split(fields, ",")
		}
		out.Activities = append(out.Activities, a)
	}
	return out, rows.Err()
}
