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

// SaveState reads the state protected by the current write transaction.
type SaveState interface {
	Parent(id int64) (kind string, parentID int64, err error)
	Issue(id int64) (issue.State, error)
}

// PrepareSave applies the same rules to edits, demo imports and undo.
func PrepareSave(i Item, state SaveState, at time.Time, users []string) (Item, error) {
	i, err := Normalize(i)
	if err != nil {
		return Item{}, err
	}
	visited := map[int64]bool{}
	for p := i.Parent; p != 0; {
		if p == i.ID || visited[p] {
			return Item{}, errors.New("親子関係が循環します")
		}
		visited[p] = true
		kind, next, err := state.Parent(p)
		if err != nil {
			return Item{}, err
		}
		if p == i.Parent && !allowsParent(i.Kind, kind) {
			return Item{}, ErrInvalid
		}
		p = next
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
		if err := issue.ValidateAssignments(i.Assignments, previous.Assignments, users); err != nil {
			return Item{}, err
		}
		i.CompletedAt = previous.CompletionTime(i.Status, at)
	}
	i.UpdatedAt = at.UTC().Format(time.RFC3339Nano)
	return i, nil
}
