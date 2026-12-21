package item

import (
	"database/sql"
	"encoding/json"
	"errors"
	"time"

	"github.com/s4na/kifu/internal/calendar"
	"github.com/s4na/kifu/internal/issue"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

func (s Service) Save(i Item) (Item, error) {
	return s.save(i, nil)
}

type TodoExtraction struct {
	Parent  Item   `json:"parent"`
	Title   string `json:"title"`
	Indexes []int  `json:"indexes"`
}

func (s Service) ExtractTodos(req TodoExtraction) (Item, error) {
	parent := req.Parent
	if parent.Kind != "issue" || len(req.Indexes) == 0 {
		return Item{}, ErrInvalid
	}
	selected := make([]bool, len(parent.Todos))
	for _, index := range req.Indexes {
		if index < 0 || index >= len(selected) || selected[index] {
			return Item{}, ErrInvalid
		}
		selected[index] = true
	}
	child := Item{Kind: "issue", Title: req.Title, Status: "todo"}
	parent.Todos = nil
	for n, todo := range req.Parent.Todos {
		if selected[n] {
			child.Todos = append(child.Todos, todo)
		} else {
			parent.Todos = append(parent.Todos, todo)
		}
	}
	return s.save(parent, &child)
}

func (s Service) save(i Item, child *Item) (Item, error) {
	var saved Item
	err := s.DB.Write(func(tx sqlite.Tx) error {
		var err error
		at := time.Now()
		saved, err = s.saveAt(tx, i, at)
		if err != nil {
			return err
		}
		if child != nil {
			if saved.Archived != "" {
				return ErrInvalid
			}
			child.Parent = saved.ID
			_, err = s.saveAt(tx, *child, at)
		}
		if err != nil {
			return err
		}
		// Return computed effort and archive metadata from this transaction, never from the draft.
		rows, err := tx.Query("SELECT body,related_urls,"+summaryColumns+" FROM items WHERE id=?", saved.ID)
		if err != nil {
			return err
		}
		items, err := readItems(rows, listQuery{})
		if err != nil {
			return err
		}
		if len(items) != 1 {
			return sql.ErrNoRows
		}
		saved = items[0]
		return nil
	})
	return saved, err
}

// SaveAt restores a demo or undo snapshot without writing a second activity.
func SaveAt(tx *sql.Tx, i Item, at time.Time) (Item, error) {
	return (Service{}).saveAt(sqlite.Tx{Tx: tx}, i, at)
}

func (s Service) saveAt(tx sqlite.Tx, i Item, at time.Time) (Item, error) {
	i, err := Normalize(i)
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
		if err := issue.ValidateAssignments(i.Assignments, previous.Assignments, s.Users); err != nil {
			return Item{}, err
		}
		i.CompletedAt = previous.CompletionTime(i.Status, at)
	}
	i.UpdatedAt = at.UTC().Format(time.RFC3339Nano)
	return s.persist(tx, i, false)
}

func parent(tx sqlite.Tx, id int64) (string, int64, error) {
	var kind string
	var parent int64
	err := tx.QueryRow("SELECT kind,parent_id FROM items WHERE id=?", id).Scan(&kind, &parent)
	return kind, parent, err
}

func (s Service) persist(tx sqlite.Tx, i Item, generated bool) (Item, error) {
	before, err := snapshot(tx, i.ID)
	if err != nil {
		return Item{}, err
	}
	if !generated && i.Recurrence != "" && (before == nil || before["due"] != i.Due || before["recurrence"] != i.Recurrence) {
		if _, err := calendar.Upcoming(tx, calendar.PreviewRequest{ID: i.ID, Due: i.Due, Recurrence: i.Recurrence}, 1); err != nil {
			return Item{}, err
		}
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
		err = tx.QueryRow(`INSERT INTO items(priority,recurrence,resume_date,release_date,related_urls,assignments,planned_start,planned_end,body,todos,kind,title,parent_id,status,due,mode,query,created_at,completed_at,updated_at)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,nullif(?,''),nullif(?,''),nullif(?,'')) RETURNING id,version`, i.Priority, i.Recurrence, i.ResumeDate, i.ReleaseDate, string(links), assignments, i.PlannedStart, i.PlannedEnd, i.Body, todos, i.Kind, i.Title, i.Parent, i.Status, i.Due, i.Mode, i.Query, i.CreatedAt, i.CompletedAt, i.UpdatedAt).Scan(&i.ID, &i.Version)
	} else {
		err = tx.QueryRow(`UPDATE items SET priority=?,recurrence=?,resume_date=?,release_date=?,related_urls=?,assignments=?,planned_start=?,planned_end=?,title=?,parent_id=?,status=?,due=?,mode=?,query=?,body=?,todos=?,board_order=CASE WHEN status=? THEN board_order END,
 completed_at=nullif(?,''),version=version+1
 WHERE id=? AND kind=? AND version=? RETURNING version,coalesce(board_order,0),coalesce(archived_at,''),coalesce(created_at,''),coalesce(completed_at,'')`,
			i.Priority, i.Recurrence, i.ResumeDate, i.ReleaseDate, string(links), assignments, i.PlannedStart, i.PlannedEnd, i.Title, i.Parent, i.Status, i.Due, i.Mode, i.Query, i.Body, todos, i.Status, i.CompletedAt, i.ID, i.Kind, i.Version).Scan(&i.Version, &i.BoardOrder, &i.Archived, &i.CreatedAt, &i.CompletedAt)
		err = sqlite.UpdateError(err)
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
	if err := s.changed(tx, i.ID, before, i.Assignments); err != nil {
		return Item{}, err
	}
	if i.Status == "done" && i.Recurrence != "" && before["status"] != "done" && tx.Source != "" {
		return i, s.repeatIssue(tx, i.ID)
	}
	return i, nil
}
