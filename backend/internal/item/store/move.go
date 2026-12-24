package store

import (
	"time"

	"github.com/s4na/kifu/internal/activity"
	"github.com/s4na/kifu/internal/issue"
	"github.com/s4na/kifu/internal/item"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

func (s Repository) Move(m item.Move) (item.Move, error) {
	err := s.DB.Write(func(tx sqlite.Tx) error {
		var kind string
		if err := tx.QueryRow("SELECT kind FROM items WHERE id=?", m.ID).Scan(&kind); err != nil {
			return err
		}
		var previous issue.State
		if kind == "issue" {
			state, err := issueState(tx, m.ID)
			if err != nil {
				return err
			}
			previous = state
		}
		completed, err := m.CompletionTime(kind, previous, time.Now())
		if err != nil {
			return err
		}
		ids, err := column(tx, kind, m.Status, m.ID)
		if err != nil {
			return err
		}
		ids, err = m.Place(ids)
		if err != nil {
			return err
		}
		m.Version, err = s.setPosition(tx, m, kind, completed, ids)
		return err
	})
	return m, err
}

func (s Repository) setPosition(tx sqlite.Tx, m item.Move, kind, completed string, ids []int64) (int64, error) {
	var version int64
	before, err := snapshot(tx, m.ID)
	if err != nil {
		return 0, err
	}
	if err := rememberPosition(tx, kind, before, m.ID); err != nil {
		return 0, err
	}
	err = tx.QueryRow(`UPDATE items SET status=?,completed_at=nullif(?,''),version=version+1
 WHERE kind=? AND id=? AND version=? RETURNING version`, m.Status, completed, kind, m.ID, m.Version).Scan(&version)
	if err != nil {
		return 0, sqlite.UpdateError(err)
	}
	if err := renumber(tx, ids); err != nil {
		return 0, err
	}
	a := activity.Activity{ItemID: m.ID, Action: "move"}
	if before["status"] != m.Status {
		a.FromStatus = before["status"]
		a.ToStatus = m.Status
	}
	if err := reversible(tx, a, before); err != nil {
		return 0, err
	}
	if item.StartsNextOccurrence(before["status"], m.Status, before["recurrence"]) {
		return version, s.repeatIssue(tx, m.ID)
	}
	return version, nil
}
