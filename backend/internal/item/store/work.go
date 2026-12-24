package store

import (
	"errors"

	"github.com/s4na/kifu/internal/item"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

func (s Repository) SaveWork(w item.WorkLog, minutes int64) (item.WorkLog, error) {
	err := s.DB.Write(func(tx sqlite.Tx) error {
		if w.IssueID != 0 {
			var kind string
			if err := tx.QueryRow("SELECT kind FROM items WHERE id=?", w.IssueID).Scan(&kind); err != nil || kind != "issue" {
				return errors.New("イシューを指定してください")
			}
		}
		var overlap bool
		if err := tx.QueryRow("SELECT EXISTS(SELECT 1 FROM work_logs WHERE user=? AND start<? AND end>? AND id<>?)", w.User, w.End, w.Start, w.ID).Scan(&overlap); err != nil {
			return err
		}
		if overlap {
			return errors.New("同じ人の作業時間が重複しています")
		}

		if w.ID == 0 {
			return tx.QueryRow("INSERT INTO work_logs(user,start,end,issue_id,note,minutes) VALUES(?,?,?,nullif(?,0),?,?) RETURNING id", w.User, w.Start, w.End, w.IssueID, w.Note, minutes).Scan(&w.ID)
		}
		return tx.QueryRow("UPDATE work_logs SET user=?,start=?,end=?,issue_id=nullif(?,0),note=?,minutes=? WHERE id=? RETURNING id", w.User, w.Start, w.End, w.IssueID, w.Note, minutes, w.ID).Scan(&w.ID)
	})
	return w, err
}

func (s Repository) DeleteWork(t item.WorkTarget) (item.WorkTarget, error) {
	return t, s.DB.Write(func(tx sqlite.Tx) error {
		return tx.QueryRow("DELETE FROM work_logs WHERE id=? RETURNING id", t.ID).Scan(&t.ID)
	})
}

func (s Repository) WorkLogs(user, lower, upper string) ([]item.WorkLog, error) {
	var logs []item.WorkLog
	rows, err := s.DB.Query("SELECT id,user,start,end,coalesce(issue_id,0),note FROM work_logs WHERE user=? AND start<? AND end>? ORDER BY start", user, upper, lower)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	for rows.Next() {
		var w item.WorkLog
		if err := rows.Scan(&w.ID, &w.User, &w.Start, &w.End, &w.IssueID, &w.Note); err != nil {
			return nil, err
		}
		logs = append(logs, w)
	}
	return logs, rows.Err()
}

func (s Repository) GetWork(id int64) (item.WorkLog, error) {
	var w item.WorkLog
	err := s.DB.QueryRow("SELECT id,user,start,end,coalesce(issue_id,0),note FROM work_logs WHERE id=?", id).Scan(&w.ID, &w.User, &w.Start, &w.End, &w.IssueID, &w.Note)
	return w, err
}
