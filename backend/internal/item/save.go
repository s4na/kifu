package item

import (
	"database/sql"
	"encoding/json"
	"errors"
	"time"

	"github.com/s4na/kifu/internal/issue"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

func (s Service) Save(i Item) (Item, error) {
	var saved Item
	err := s.DB.Write(func(tx sqlite.Tx) error {
		var err error
		saved, err = saveAt(tx, i, time.Now(), s.Users)
		return err
	})
	return saved, err
}

// SaveAt restores a demo or undo snapshot without writing a second activity.
func SaveAt(tx *sql.Tx, i Item, at time.Time) (Item, error) {
	return saveAt(sqlite.Tx{Tx: tx}, i, at, nil)
}

func saveAt(tx sqlite.Tx, i Item, at time.Time, users []string) (Item, error) {
	i, err := normalize(i)
	if err != nil {
		return Item{}, err
	}
	for p := i.Parent; p != 0; {
		if p == i.ID {
			return Item{}, errors.New("親子関係が循環します")
		}
		kind, next, err := parent(tx, p)
		if err != nil {
			return Item{}, err
		}
		if p == i.Parent && !allowsParent(i.Kind, kind) {
			return Item{}, ErrInvalid
		}
		p = next
	}
	i.BoardOrder = 0
	i.CreatedAt, i.CompletedAt, i.Archived = "", "", ""
	if i.Kind == "issue" {
		var previous issue.State
		if i.ID == 0 {
			i.CreatedAt = at.UTC().Format(time.RFC3339Nano)
		} else {
			previous, err = issueState(tx, i.ID)
			if err != nil {
				return Item{}, err
			}
		}
		if i.Assignments == nil {
			i.Assignments = previous.Assignments
		}
		if err := issue.ValidateAssignments(i.Assignments, previous.Assignments, users); err != nil {
			return Item{}, err
		}
		i.CompletedAt = previous.CompletionTime(i.Status, at)
	}
	return persist(tx, i)
}

func parent(tx sqlite.Tx, id int64) (string, int64, error) {
	var kind string
	var parent int64
	err := tx.QueryRow("SELECT kind,parent_id FROM items WHERE id=?", id).Scan(&kind, &parent)
	return kind, parent, err
}

func persist(tx sqlite.Tx, i Item) (Item, error) {
	before, err := snapshot(tx, i.ID)
	if err != nil {
		return Item{}, err
	}
	if before != nil && i.Kind == "issue" && before["status"] != i.Status {
		if err := rememberPosition(tx, before, i.ID); err != nil {
			return Item{}, err
		}
	}
	if i.RelatedURLs == nil {
		i.RelatedURLs = []string{}
	}
	links, err := json.Marshal(i.RelatedURLs)
	if err != nil {
		return Item{}, err
	}
	assignments := "[]"
	if len(i.Assignments) > 0 {
		raw, err := json.Marshal(i.Assignments)
		if err != nil {
			return Item{}, err
		}
		assignments = string(raw)
	}
	todos := "[]"
	if len(i.Todos) > 0 {
		encoded, err := json.Marshal(i.Todos)
		if err != nil {
			return Item{}, err
		}
		todos = string(encoded)
	}

	if i.ID == 0 {
		err = tx.QueryRow(`INSERT INTO items(resume_date,release_date,related_urls,assignments,planned_start,planned_end,body,todos,kind,title,parent_id,status,due,mode,query,created_at,completed_at)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,nullif(?,''),nullif(?,'')) RETURNING id,version`, i.ResumeDate, i.ReleaseDate, string(links), assignments, i.PlannedStart, i.PlannedEnd, i.Body, todos, i.Kind, i.Title, i.Parent, i.Status, i.Due, i.Mode, i.Query, i.CreatedAt, i.CompletedAt).Scan(&i.ID, &i.Version)
	} else {
		err = tx.QueryRow(`UPDATE items SET resume_date=?,release_date=?,related_urls=?,assignments=?,planned_start=?,planned_end=?,title=?,parent_id=?,status=?,due=?,mode=?,query=?,body=?,todos=?,board_order=CASE WHEN status=? THEN board_order END,
 completed_at=nullif(?,''),version=version+1
 WHERE id=? AND kind=? AND version=? RETURNING version,coalesce(board_order,0),coalesce(archived_at,''),coalesce(created_at,''),coalesce(completed_at,'')`,
			i.ResumeDate, i.ReleaseDate, string(links), assignments, i.PlannedStart, i.PlannedEnd, i.Title, i.Parent, i.Status, i.Due, i.Mode, i.Query, i.Body, todos, i.Status, i.CompletedAt, i.ID, i.Kind, i.Version).Scan(&i.Version, &i.BoardOrder, &i.Archived, &i.CreatedAt, &i.CompletedAt)
		err = updateError(err)
	}
	if err != nil {
		return Item{}, err
	}
	if i.Kind == "issue" {
		if _, err := tx.Exec("DELETE FROM issue_tags WHERE issue_id=?", i.ID); err != nil {
			return Item{}, err
		}
		for _, tag := range i.Tags {
			if _, err := tx.Exec("INSERT INTO issue_tags(issue_id,tag) VALUES(?,?)", i.ID, tag); err != nil {
				return Item{}, err
			}
		}
	}
	return i, changed(tx, i.ID, before)
}
