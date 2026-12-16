package item

import (
	"errors"
	"slices"
	"time"

	"github.com/s4na/kifu/internal/activity"
	"github.com/s4na/kifu/internal/issue"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

type Move struct {
	ID      int64  `json:"id"`
	Version int64  `json:"version"`
	Status  string `json:"status"`
	Before  int64  `json:"before_id,omitempty"`
}

func (s Service) Move(m Move) (Move, error) {
	if !issue.ValidStatus(m.Status) || m.ID <= 0 || m.Before == m.ID {
		return m, errors.New("移動先が正しくありません")
	}
	err := s.DB.Write(func(tx sqlite.Tx) error {
		prev, err := issueState(tx, m.ID)
		if err != nil {
			return err
		}
		ids, err := column(tx, m.Status, m.ID)
		if err != nil {
			return err
		}
		at := len(ids)
		if m.Before != 0 {
			at = slices.Index(ids, m.Before)
			if at < 0 {
				return errors.New("移動先が変更されました。再読み込みしてください")
			}
		}
		ids = slices.Insert(ids, at, m.ID)

		m.Version, err = s.setPosition(tx, m, prev.CompletionTime(m.Status, time.Now()), ids)
		return err
	})
	return m, err
}

func (s Service) setPosition(tx sqlite.Tx, m Move, completed string, ids []int64) (int64, error) {
	var version int64
	before, err := snapshot(tx, m.ID)
	if err != nil {
		return 0, err
	}
	if err := rememberPosition(tx, before, m.ID); err != nil {
		return 0, err
	}
	err = tx.QueryRow(`UPDATE items SET status=?,completed_at=nullif(?,''),version=version+1
 WHERE kind='issue' AND id=? AND version=? RETURNING version`, m.Status, completed, m.ID, m.Version).Scan(&version)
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
	if a.ToStatus == "done" && before["recurrence"] != "" {
		return version, s.repeatIssue(tx, m.ID)
	}
	return version, nil
}
