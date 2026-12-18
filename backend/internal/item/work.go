package item

import (
	"errors"
	"slices"
	"time"

	"github.com/s4na/kifu/internal/persistence/sqlite"
)

const minuteLayout = "2006-01-02T15:04"

type WorkLog struct {
	ID      int64  `json:"id,omitempty"`
	User    string `json:"user"`
	Start   string `json:"start"`
	End     string `json:"end"`
	IssueID int64  `json:"issue_id,omitempty"`
	Note    string `json:"note,omitempty"`
}
type WorkTarget struct {
	ID int64 `json:"id"`
}
type WorkQuery struct {
	Month string `json:"month"`
	User  string `json:"user"`
}
type WorkTotal struct {
	ID       int64   `json:"id"`
	Title    string  `json:"title"`
	Kind     string  `json:"kind"`
	Archived bool    `json:"archived"`
	Minutes  int     `json:"minutes"`
	Hours    float64 `json:"lifetime_hours"`
}
type WorkReport struct {
	Logs    []WorkLog   `json:"logs"`
	Totals  []WorkTotal `json:"totals"`
	Minutes int         `json:"minutes"`
}

func (s Service) SaveWork(w WorkLog) (WorkLog, error) {
	start, e := time.Parse(minuteLayout, w.Start)
	end, f := time.Parse(minuteLayout, w.End)
	if e != nil || f != nil || start.Format(minuteLayout) != w.Start || end.Format(minuteLayout) != w.End || !end.After(start) || start.Year() < 1 {
		return w, errors.New("開始と終了を YYYY-MM-DDTHH:MM で順に指定してください")
	}
	if w.User == "" || !slices.Contains(s.Users, w.User) {
		return w, errors.New("登録済みのメンバーを選んでください")
	}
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
		minutes := (end.Unix() - start.Unix()) / 60
		if w.ID == 0 {
			return tx.QueryRow("INSERT INTO work_logs(user,start,end,issue_id,note,minutes) VALUES(?,?,?,nullif(?,0),?,?) RETURNING id", w.User, w.Start, w.End, w.IssueID, w.Note, minutes).Scan(&w.ID)
		}
		return tx.QueryRow("UPDATE work_logs SET user=?,start=?,end=?,issue_id=nullif(?,0),note=?,minutes=? WHERE id=? RETURNING id", w.User, w.Start, w.End, w.IssueID, w.Note, minutes, w.ID).Scan(&w.ID)
	})
	return w, err
}

func (s Service) DeleteWork(t WorkTarget) (WorkTarget, error) {
	return t, s.DB.Write(func(tx sqlite.Tx) error {
		return tx.QueryRow("DELETE FROM work_logs WHERE id=? RETURNING id", t.ID).Scan(&t.ID)
	})
}

func (s Service) Work(q WorkQuery) (WorkReport, error) {
	r := WorkReport{Logs: []WorkLog{}, Totals: []WorkTotal{}}
	from, err := time.Parse("2006-01", q.Month)
	if err != nil || from.Year() < 1 || q.User == "" {
		return r, errors.New("対象月とメンバーを指定してください")
	}
	to := from.AddDate(0, 1, 0)
	upper := to.Format(minuteLayout)
	if to.Year() > 9999 {
		upper = ":"
	}
	rows, err := s.DB.Query("SELECT id,user,start,end,coalesce(issue_id,0),note FROM work_logs WHERE user=? AND start<? AND end>? ORDER BY start", q.User, upper, from.Format(minuteLayout))
	if err != nil {
		return r, err
	}
	defer rows.Close()
	monthly := map[int64]int{}
	for rows.Next() {
		var w WorkLog
		if err := rows.Scan(&w.ID, &w.User, &w.Start, &w.End, &w.IssueID, &w.Note); err != nil {
			return r, err
		}
		a, _ := time.Parse(minuteLayout, w.Start)
		b, _ := time.Parse(minuteLayout, w.End)
		m := int((min(b.Unix(), to.Unix()) - max(a.Unix(), from.Unix())) / 60)
		monthly[w.IssueID] += m
		r.Minutes += m
		r.Logs = append(r.Logs, w)
	}
	if err := rows.Err(); err != nil {
		return r, err
	}
	filter := search(Filter{Query: "archived:all"})
	filter.Summary = true
	items, err := s.list(filter)
	if err != nil {
		return r, err
	}
	parents := map[int64]int64{}
	totals := map[int64]*WorkTotal{}
	for _, i := range items {
		if i.Kind != "issue" && i.Kind != "project" {
			continue
		}
		parents[i.ID] = i.Parent
		t := &WorkTotal{ID: i.ID, Kind: i.Kind, Title: i.Title, Archived: i.Archived != "", Minutes: monthly[i.ID]}
		for _, a := range i.Effort {
			if a.User == q.User {
				t.Hours = a.ActualHours
			}
		}
		totals[i.ID] = t
	}
	for _, i := range items {
		if i.Kind != "issue" {
			continue
		}
		for p := i.Parent; p != 0; p = parents[p] {
			if project := totals[p]; project != nil && project.Kind == "project" {
				project.Minutes += totals[i.ID].Minutes
				project.Hours += totals[i.ID].Hours
				break
			}
		}
	}
	for _, i := range items {
		if t := totals[i.ID]; t != nil {
			r.Totals = append(r.Totals, *t)
		}
	}
	return r, nil
}

func (s Service) GetWork(id int64) (WorkLog, error) {
	var w WorkLog
	err := s.DB.QueryRow("SELECT id,user,start,end,coalesce(issue_id,0),note FROM work_logs WHERE id=?", id).Scan(&w.ID, &w.User, &w.Start, &w.End, &w.IssueID, &w.Note)
	return w, err
}
