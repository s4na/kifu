package item

import "github.com/s4na/kifu/internal/domain/issue"

// The list and voice commands send only the fields the user changed.
// An empty string or a zero parent clears the value, omission preserves it.
type ItemUpdate struct {
	ID         int64    `json:"id"`
	Version    int64    `json:"version"`
	Title      *string  `json:"title,omitempty"`
	Parent     *int64   `json:"parent_id,omitempty"`
	Status     *string  `json:"status,omitempty"`
	Due        *string  `json:"due,omitempty"`
	Priority   *string  `json:"priority,omitempty"`
	Recurrence *string  `json:"recurrence,omitempty"`
	Body       *string  `json:"body,omitempty"`
	Tags       []string `json:"tags,omitempty"`
	Mode       *string  `json:"mode,omitempty"`
	Query      *string  `json:"query,omitempty"`
	AddTodo    *string  `json:"add_todo,omitempty"`
}

type ItemVersion struct {
	ID      int64 `json:"id"`
	Version int64 `json:"version"`
}

func (s Service) Update(u ItemUpdate) (ItemVersion, error) {
	i, err := s.Get("", u.ID)
	if err != nil {
		return ItemVersion{}, err
	}
	// Save also checks this version in the UPDATE if another writer wins the race.
	if u.Version != i.Version {
		return ItemVersion{}, ErrConflict
	}
	if u.Title != nil {
		i.Title = *u.Title
	}
	if u.Parent != nil {
		i.Parent = *u.Parent
	}
	if u.Status != nil {
		i.Status = *u.Status
	}
	if u.Due != nil {
		i.Due = *u.Due
	}
	if u.Priority != nil {
		i.Priority = *u.Priority
	}
	if u.Recurrence != nil {
		i.Recurrence = *u.Recurrence
	}
	if u.Body != nil {
		i.Body = *u.Body
	}
	if u.Tags != nil {
		i.Tags = u.Tags
	}
	if u.Mode != nil {
		i.Mode = *u.Mode
	}
	if u.Query != nil {
		i.Query = *u.Query
	}
	if u.AddTodo != nil {
		i.Todos = append(i.Todos, issue.Todo{Title: *u.AddTodo})
	}
	saved, err := s.Save(i)
	return ItemVersion{ID: saved.ID, Version: saved.Version}, err
}
