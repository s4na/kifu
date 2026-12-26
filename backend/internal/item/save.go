package item

import (
	"errors"
	"time"

	"github.com/s4na/kifu/internal/issue"
)

type EditStore interface {
	SaveWithChild(i Item, child *Item, users []string) (Item, error)
	Archive(a Archive) (Archive, error)
	CheckTodo(c TodoCheck) (TodoCheck, error)
	Undo(req UndoRequest) (UndoRequest, error)
}

func (s Service) Save(i Item) (Item, error) {
	return s.stores.Edit.SaveWithChild(i, nil, s.Users)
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
	return s.stores.Edit.SaveWithChild(parent, &child, s.Users)
}

type parentReader interface {
	Parent(id int64) (ParentState, error)
}

// SaveState reads the state protected by the current write transaction.
type SaveState interface {
	parentReader
	Issue(id int64) (issue.State, error)
}

type ParentState struct {
	Kind            string
	Parent, Version int64
	Archived        bool
}

type SaveOptions struct {
	Users []string
	// Only undo and demo imports can restore a previously stored relationship.
	Restore bool
}

// Existing children remain editable when their parent is archived.
func (i Item) validateArchivedParent(state parentReader) error {
	if i.ID != 0 {
		current, err := state.Parent(i.ID)
		if err != nil {
			return err
		}
		if current.Version != i.Version {
			return ErrConflict
		}
		if current.Parent == i.Parent {
			return nil
		}
	}
	return errors.New("アーカイブ済みの項目は親に指定できません")
}

func (i Item) validateParent(state parentReader, restore bool) error {
	visited := map[int64]bool{}
	for p := i.Parent; p != 0; {
		if p == i.ID || visited[p] {
			return errors.New("親子関係が循環します")
		}
		visited[p] = true
		row, err := state.Parent(p)
		if err != nil {
			return err
		}
		if p == i.Parent && !allowsParent(i.Kind, row.Kind) {
			return ErrInvalid
		}
		if p == i.Parent && row.Archived && !restore {
			if err := i.validateArchivedParent(state); err != nil {
				return err
			}
		}
		p = row.Parent
	}
	return nil
}

// PrepareSave also checks parent kinds and cycles when restoring a snapshot.
func PrepareSave(i Item, state SaveState, at time.Time, options SaveOptions) (Item, error) {
	i, err := Normalize(i)
	if err != nil {
		return Item{}, err
	}
	if err := i.validateParent(state, options.Restore); err != nil {
		return Item{}, err
	}
	i.ProjectTitle = ""
	i.BoardOrder = 0
	i.CreatedAt, i.CompletedAt, i.Archived = "", "", ""
	if i.Kind == "issue" {
		var previous issue.State
		if i.ID == 0 {
			i.CreatedAt = at.UTC().Format(time.RFC3339Nano)
		} else {
			previous, err = state.Issue(i.ID)
			if err != nil {
				return Item{}, err
			}
		}
		if i.Assignments == nil {
			i.Assignments = previous.Assignments
		}
		if err := issue.ValidateAssignments(i.Assignments, previous.Assignments, options.Users); err != nil {
			return Item{}, err
		}
		i.CompletedAt = previous.CompletionTime(i.Status, at)
	}
	i.UpdatedAt = at.UTC().Format(time.RFC3339Nano)
	return i, nil
}
