package main

import (
	"errors"
	"fmt"
	"slices"
	"time"
)

type Move struct {
	ID     int64  `json:"id"`
	Status string `json:"status"`
	Before int64  `json:"before_id,omitempty"`
}
type TodoCheck struct {
	ID    int64  `json:"id"`
	Index int    `json:"index"`
	Title string `json:"title"`
	Done  bool   `json:"done"`
}

func validStatus(status string) bool {
	switch status {
	case "backlog", "todo", "in_progress", "waiting", "done":
		return true
	}
	return false
}

func (s Store) checkTodo(c TodoCheck) (TodoCheck, error) {
	if c.Index < 0 || c.Title == "" {
		return c, errors.New("Todoが見つかりません")
	}
	path := fmt.Sprintf("$[%d]", c.Index)
	err := s.QueryRow(`UPDATE items SET todos=json_set(todos,?,json(?))
 WHERE id=? AND kind='issue' AND json_extract(todos,?)=? RETURNING id`,
		path+".done", fmt.Sprint(c.Done), c.ID, path+".title", c.Title).Scan(&c.ID)
	return c, err
}

func (s Store) move(m Move) (Move, error) {
	if !validStatus(m.Status) || m.ID <= 0 || m.Before == m.ID {
		return m, errors.New("移動先が正しくありません")
	}
	tx, err := s.Begin()
	if err != nil {
		return m, err
	}
	defer tx.Rollback()
	rows, err := tx.Query(`SELECT id FROM items WHERE kind='issue' AND status=? AND id!=?
 ORDER BY board_order IS NULL,board_order,id`, m.Status, m.ID)
	if err != nil {
		return m, err
	}
	var ids []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return m, err
		}
		ids = append(ids, id)
	}
	if err := rows.Err(); err != nil {
		return m, err
	}
	at := len(ids)
	if m.Before != 0 {
		at = slices.Index(ids, m.Before)
		if at < 0 {
			return m, errors.New("移動先が変更されました。再読み込みしてください")
		}
	}
	ids = slices.Insert(ids, at, m.ID)
	if err := tx.QueryRow(`UPDATE items SET status=?,
 completed_at=CASE WHEN ?!='done' THEN NULL WHEN status='done' THEN completed_at ELSE ? END
 WHERE kind='issue' AND id=? RETURNING id`, m.Status, m.Status, time.Now().UTC().Format(time.RFC3339Nano), m.ID).Scan(&m.ID); err != nil {
		return m, err
	}
	stmt, err := tx.Prepare("UPDATE items SET board_order=? WHERE id=? AND board_order IS NOT ?")
	if err != nil {
		return m, err
	}
	defer stmt.Close()
	for n, id := range ids {
		if _, err := stmt.Exec(n+1, id, n+1); err != nil {
			return m, err
		}
	}
	return m, tx.Commit()
}
