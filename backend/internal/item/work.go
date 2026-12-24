package item

import (
	"errors"
	"slices"
	"time"
)

type WorkStore interface {
	SaveWork(w WorkLog, minutes int64) (WorkLog, error)
	WorkLogs(user, lower, upper string) ([]WorkLog, error)
	GetWork(id int64) (WorkLog, error)
	DeleteWork(t WorkTarget) (WorkTarget, error)
}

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
	return s.stores.Work.SaveWork(w, (end.Unix()-start.Unix())/60)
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
	logs, err := s.stores.Work.WorkLogs(q.User, from.Format(minuteLayout), upper)
	if err != nil {
		return r, err
	}
	if logs != nil {
		r.Logs = logs
	}
	monthly := map[int64]int{}
	for _, w := range logs {
		a, _ := time.Parse(minuteLayout, w.Start)
		b, _ := time.Parse(minuteLayout, w.End)
		m := int((min(b.Unix(), to.Unix()) - max(a.Unix(), from.Unix())) / 60)
		monthly[w.IssueID] += m
		r.Minutes += m
	}
	items, err := s.stores.Read.Summaries()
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

func (s Service) DeleteWork(t WorkTarget) (WorkTarget, error) { return s.stores.Work.DeleteWork(t) }

func (s Service) GetWork(id int64) (WorkLog, error) { return s.stores.Work.GetWork(id) }
