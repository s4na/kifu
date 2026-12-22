package item

import (
	"database/sql"
	"encoding/json"
	"errors"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/s4na/kifu/internal/activity"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

type UndoRequest struct {
	ID int64 `json:"id"`
}

func (s Service) Undo(req UndoRequest) (UndoRequest, error) {
	err := s.DB.Write(func(tx sqlite.Tx) error {
		var i Item
		var raw, action, from, todos string
		err := tx.QueryRow(`SELECT i.id,i.kind,i.version,i.status,i.todos,u.previous,a.action FROM item_undo u
 JOIN items i ON i.id=u.item_id AND i.version=u.version JOIN activity a ON a.id=u.activity_id
 WHERE u.activity_id=?`, req.ID).Scan(&i.ID, &i.Kind, &i.Version, &from, &todos, &raw, &action)
		if errors.Is(err, sql.ErrNoRows) {
			return errors.New("この変更は取り消せません。履歴を更新してください")
		}
		if err != nil {
			return err
		}
		var old map[string]string
		if err := json.Unmarshal([]byte(raw), &old); err != nil {
			return err
		}
		event := activity.Activity{Action: "undo", ItemID: i.ID, RelatedID: req.ID}
		switch action {
		case "create", "archive", "restore":
			at := old["archived_at"]
			if action == "create" {
				at = time.Now().UTC().Format(time.RFC3339Nano)
			}
			if _, err := tx.Exec("UPDATE items SET archived_at=nullif(?,''),archive_reason=?,version=version+1 WHERE id=?", at, old["archive_reason"], i.ID); err != nil {
				return err
			}
		default:
			i.Title, i.Status, i.Due, i.Mode, i.Query, i.Body = old["title"], old["status"], old["due"], old["mode"], old["query"], old["body"]
			i.Recurrence = old["recurrence"]
			i.ResumeDate = old["resume_date"]
			i.ReleaseDate = old["release_date"]
			if raw := old["related_urls"]; raw != "" {
				if err := json.Unmarshal([]byte(raw), &i.RelatedURLs); err != nil {
					return err
				}
			}
			i.PlannedStart, i.PlannedEnd = old["planned_start"], old["planned_end"]
			i.Parent, err = strconv.ParseInt(old["parent_id"], 10, 64)
			if err != nil {
				return err
			}
			if raw := old["assignments"]; raw != "" {
				if err := json.Unmarshal([]byte(raw), &i.Assignments); err != nil {
					return err
				}
			}
			i.Tags = strings.Fields(old["tags"])
			if err := json.Unmarshal([]byte(old["todos"]), &i.Todos); err != nil {
				return err
			}
			// Use normal parent and cycle validation, but emit only one activity for the reversal.
			if _, err := SaveAt(tx.Tx, i, time.Now()); err != nil {
				return err
			}
			if todos != old["todos"] && completedTodo(todos, old["todos"]) {
				event.Fields = []string{"todo_completed"}
			}
			if i.Status != from {
				event.FromStatus = from
				event.ToStatus = i.Status
			}
			if _, err := tx.Exec("UPDATE items SET completed_at=nullif(?,'') WHERE id=?", old["completed_at"], i.ID); err != nil {
				return err
			}
			if pos := old["position"]; pos != "" {
				index, err := strconv.Atoi(pos)
				if err != nil {
					return err
				}
				ids, err := column(tx, i.Kind, i.Status, i.ID)
				if err != nil {
					return err
				}
				if err := renumber(tx, slices.Insert(ids, min(index, len(ids)), i.ID)); err != nil {
					return err
				}
			}
		}
		if _, err := tx.Exec("DELETE FROM item_undo WHERE item_id=?", i.ID); err != nil {
			return err
		}
		return recordChange(tx, event, action == "create" || action == "restore")
	})
	return req, err
}
