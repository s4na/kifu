package item

import (
	"errors"
	"time"

	"github.com/s4na/kifu/internal/domain/issue"
)

type Service struct {
	Repo  Repository
	Users []string
}

func (s Service) List(f Filter) ([]Item, error) { return s.Repo.ListItems(search(f)) }

// Get also finds archived items, but never treats a missing ID as a list request.
func (s Service) Get(kind string, id int64) (Item, error) {
	if id <= 0 {
		return Item{}, ErrInvalid
	}
	rows, err := s.List(Filter{Kind: kind, ID: id, Query: "archived:all"})
	if err != nil {
		return Item{}, err
	}
	if len(rows) != 1 {
		return Item{}, errors.New("指定した種類と ID の項目が見つかりません")
	}
	return rows[0], nil
}

func (s Service) Archive(a Archive) (Archive, error) {
	return a, s.Repo.SetArchive(a, time.Now().UTC().Format(time.RFC3339Nano))
}

func (s Service) Save(i Item) (Item, error) {
	var saved Item
	err := s.Repo.WriteItem(func(tx Writer) error {
		var err error
		saved, err = saveAt(tx, i, time.Now(), s.Users)
		return err
	})
	return saved, err
}

// SaveAt also imports demo items under one transaction with a fixed clock.
func SaveAt(tx Writer, i Item, at time.Time) (Item, error) {
	return saveAt(tx, i, at, nil)
}

func saveAt(tx Writer, i Item, at time.Time, users []string) (Item, error) {
	i, err := Normalize(i)
	if err != nil {
		return Item{}, err
	}
	for p := i.Parent; p != 0; {
		if p == i.ID {
			return Item{}, errors.New("親子関係が循環します")
		}
		kind, next, err := tx.Parent(p)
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
			previous, err = tx.IssueState(i.ID)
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
	return tx.Persist(i)
}
