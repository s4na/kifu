package sqlite

import (
	"database/sql"
	"encoding/json"
	"errors"

	"github.com/s4na/kifu/internal/domain/activity"
	"github.com/s4na/kifu/internal/domain/issue"
	"github.com/s4na/kifu/internal/domain/item"
)

func updateError(err error) error {
	if errors.Is(err, sql.ErrNoRows) {
		return item.ErrConflict
	}
	return err
}

func (tx writer) Parent(id int64) (string, int64, error) {
	var kind string
	var parent int64
	err := tx.QueryRow("SELECT kind,parent_id FROM items WHERE id=?", id).Scan(&kind, &parent)
	return kind, parent, err
}

func (tx writer) Persist(i item.Item) (item.Item, error) {
	return tx.persist(i, false)
}

// A generated issue has already been validated for its own date. Do not
// require another occurrence beyond it (e.g. at the holiday data boundary).
func (tx writer) persist(i item.Item, generated bool) (item.Item, error) {
	before, err := tx.snapshot(i.ID)
	if err != nil {
		return item.Item{}, err
	}
	if !generated && i.Recurrence != "" && (before == nil || before["due"] != i.Due || before["recurrence"] != i.Recurrence) {
		if _, err := upcoming(tx, issue.PreviewRequest{ID: i.ID, Due: i.Due, Recurrence: i.Recurrence}, 1); err != nil {
			return item.Item{}, err
		}
	}
	if before != nil && i.Kind == "issue" && before["status"] != i.Status {
		if err := tx.rememberPosition(before, i.ID); err != nil {
			return item.Item{}, err
		}
	}
	if i.RelatedURLs == nil {
		i.RelatedURLs = []string{}
	}
	links, err := json.Marshal(i.RelatedURLs)
	if err != nil {
		return item.Item{}, err
	}
	assignments := "[]"
	if len(i.Assignments) > 0 {
		raw, err := json.Marshal(i.Assignments)
		if err != nil {
			return item.Item{}, err
		}
		assignments = string(raw)
	}
	todos := "[]"
	if len(i.Todos) > 0 {
		encoded, err := json.Marshal(i.Todos)
		if err != nil {
			return item.Item{}, err
		}
		todos = string(encoded)
	}

	if i.ID == 0 {
		err = tx.QueryRow(`INSERT INTO items(priority,recurrence,resume_date,release_date,related_urls,assignments,planned_start,planned_end,body,todos,kind,title,parent_id,status,due,mode,query,created_at,completed_at)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,nullif(?,''),nullif(?,'')) RETURNING id,version`, i.Priority, i.Recurrence, i.ResumeDate, i.ReleaseDate, string(links), assignments, i.PlannedStart, i.PlannedEnd, i.Body, todos, i.Kind, i.Title, i.Parent, i.Status, i.Due, i.Mode, i.Query, i.CreatedAt, i.CompletedAt).Scan(&i.ID, &i.Version)
	} else {
		err = tx.QueryRow(`UPDATE items SET priority=?,recurrence=?,resume_date=?,release_date=?,related_urls=?,assignments=?,planned_start=?,planned_end=?,title=?,parent_id=?,status=?,due=?,mode=?,query=?,body=?,todos=?,board_order=CASE WHEN status=? THEN board_order END,
 completed_at=nullif(?,''),version=version+1
 WHERE id=? AND kind=? AND version=? RETURNING version,coalesce(board_order,0),coalesce(archived_at,''),coalesce(created_at,''),coalesce(completed_at,'')`,
			i.Priority, i.Recurrence, i.ResumeDate, i.ReleaseDate, string(links), assignments, i.PlannedStart, i.PlannedEnd, i.Title, i.Parent, i.Status, i.Due, i.Mode, i.Query, i.Body, todos, i.Status, i.CompletedAt, i.ID, i.Kind, i.Version).Scan(&i.Version, &i.BoardOrder, &i.Archived, &i.CreatedAt, &i.CompletedAt)
		err = updateError(err)
	}
	if err != nil {
		return item.Item{}, err
	}
	if i.Kind == "issue" {
		if _, err := tx.Exec("DELETE FROM issue_tags WHERE issue_id=?", i.ID); err != nil {
			return item.Item{}, err
		}
		for _, tag := range i.Tags {
			if _, err := tx.Exec("INSERT INTO issue_tags(issue_id,tag) VALUES(?,?)", i.ID, tag); err != nil {
				return item.Item{}, err
			}
		}
	}
	if err := tx.changed(i.ID, before, i.Assignments); err != nil {
		return item.Item{}, err
	}
	if i.Status == "done" && i.Recurrence != "" && before["status"] != "done" && tx.source != "" {
		return i, tx.repeatIssue(i.ID)
	}
	return i, nil
}

func (s DB) SetArchive(a item.Archive, now string) error {
	return s.write(func(tx writer) error {
		var archived string
		if err := tx.QueryRow("SELECT coalesce(archived_at,'') FROM items WHERE id=?", a.ID).Scan(&archived); err != nil {
			return err
		}
		if a.Archived == (archived != "") {
			return nil
		}
		action := "restore"
		if a.Archived {
			action = "archive"
		}
		if _, err := tx.Exec("UPDATE items SET archived_at=CASE WHEN ? THEN ? END WHERE id=?", a.Archived, now, a.ID); err != nil {
			return err
		}
		return tx.reversible(activity.Activity{ItemID: a.ID, Action: action}, map[string]string{"archived_at": archived})
	})
}
