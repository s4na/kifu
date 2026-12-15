package main

import (
	"database/sql"
	"errors"
	_ "github.com/mattn/go-sqlite3"
	"strconv"
	"strings"
	"time"
)

type Item struct {
	ID       int64  `json:"id,omitempty"`
	Kind     string `json:"kind" jsonschema:"initiative, project, issue or view"`
	Title    string `json:"title"`
	Parent   int64  `json:"parent_id,omitempty" jsonschema:"Project belongs to initiative. Issue belongs to project or issue. 0 for root."`
	Status   string `json:"status,omitempty" jsonschema:"backlog, todo, in_progress, waiting or done"`
	Due      string `json:"due,omitempty" jsonschema:"YYYY-MM-DD or empty"`
	Mode     string `json:"mode,omitempty" jsonschema:"list, kanban or schedule for views"`
	Query    string `json:"query,omitempty" jsonschema:"Space separated title terms, status:todo, under:ID, due:YYYY-MM-DD, archived:true for views"`
	Archived string `json:"archived_at,omitempty"`
}
type Filter struct {
	Kind  string `json:"kind,omitempty"`
	ID    int64  `json:"id,omitempty"`
	Query string `json:"query,omitempty" jsonschema:"Space separated title terms, status:todo, under:ID, due:YYYY-MM-DD, archived:true or archived:all. Default active."`
}
type Archive struct {
	ID       int64 `json:"id"`
	Archived bool  `json:"archived"`
}
type Store struct{ *sql.DB }

func openStore(path string) (Store, error) {
	db, err := sql.Open("sqlite3", path+"?_busy_timeout=5000&_txlock=immediate&_journal_mode=WAL")
	if err != nil {
		return Store{}, err
	}
	db.SetMaxOpenConns(1)
	_, err = db.Exec(`CREATE TABLE IF NOT EXISTS items (
 id INTEGER PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL,
 parent_id INTEGER NOT NULL, status TEXT NOT NULL, due TEXT NOT NULL,
 mode TEXT NOT NULL, query TEXT NOT NULL, archived_at TEXT)`)
	return Store{db}, err
}
func (s Store) list(f Filter) ([]Item, error) {
	rows, err := s.Query("SELECT id,kind,title,parent_id,status,due,mode,query,coalesce(archived_at,'') FROM items ORDER BY id")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var all []Item
	parents := map[int64]int64{}
	for rows.Next() {
		var i Item
		if err := rows.Scan(&i.ID, &i.Kind, &i.Title, &i.Parent, &i.Status, &i.Due, &i.Mode, &i.Query, &i.Archived); err != nil {
			return nil, err
		}
		parents[i.ID] = i.Parent
		all = append(all, i)
	}
	out := []Item{}
	for _, i := range all {
		if (f.Kind == "" || i.Kind == f.Kind) && (f.ID == 0 || i.ID == f.ID) && matches(i, parents, f.Query) {
			out = append(out, i)
		}
	}
	return out, rows.Err()
}
func matches(i Item, parents map[int64]int64, q string) bool {
	archived := "false"
	for _, term := range strings.Fields(q) {
		key, v, _ := strings.Cut(term, ":")
		switch key {
		case "archived":
			archived = v
		case "status":
			if i.Status != v {
				return false
			}
		case "due":
			if i.Due != v {
				return false
			}
		case "under":
			id, err := strconv.ParseInt(v, 10, 64)
			if err != nil || id <= 0 {
				return false
			}
			p := i.Parent
			for p != 0 && p != id {
				p = parents[p]
			}
			if p == 0 {
				return false
			}
		default:
			if !strings.Contains(strings.ToLower(i.Title), strings.ToLower(term)) {
				return false
			}
		}
	}
	return archived == "all" || archived == strconv.FormatBool(i.Archived != "")
}
func (s Store) save(i Item) (Item, error) {
	i.Title = strings.TrimSpace(i.Title)
	invalid := errors.New("種類、タイトル、親、ステータス、日付、表示モードを確認してください")
	if i.Title == "" || i.ID < 0 || i.Parent < 0 {
		return Item{}, invalid
	}
	switch i.Kind {
	case "initiative", "project":
	case "issue":
		if i.Status == "" {
			i.Status = "backlog"
		}
		switch i.Status {
		case "backlog", "todo", "in_progress", "waiting", "done":
		default:
			return Item{}, invalid
		}
		if _, err := time.Parse(time.DateOnly, i.Due); i.Due != "" && err != nil {
			return Item{}, invalid
		}
	case "view":
		switch i.Mode {
		case "list", "kanban", "schedule":
		default:
			return Item{}, invalid
		}
	default:
		return Item{}, invalid
	}
	if i.Kind != "issue" && (i.Status != "" || i.Due != "") || i.Kind != "view" && (i.Mode != "" || i.Query != "") {
		return Item{}, invalid
	}
	tx, err := s.Begin()
	if err != nil {
		return Item{}, err
	}
	defer tx.Rollback()
	for p := i.Parent; p != 0; {
		if p == i.ID {
			return Item{}, errors.New("親子関係が循環します")
		}
		var kind string
		var next int64
		if err := tx.QueryRow("SELECT kind,parent_id FROM items WHERE id=?", p).Scan(&kind, &next); err != nil {
			return Item{}, err
		}
		if p == i.Parent && !(i.Kind == "project" && kind == "initiative" || i.Kind == "issue" && (kind == "project" || kind == "issue")) {
			return Item{}, invalid
		}
		p = next
	}
	if i.ID == 0 {
		i.Archived = ""
		err = tx.QueryRow("INSERT INTO items(kind,title,parent_id,status,due,mode,query) VALUES(?,?,?,?,?,?,?) RETURNING id", i.Kind, i.Title, i.Parent, i.Status, i.Due, i.Mode, i.Query).Scan(&i.ID)
	} else {
		err = tx.QueryRow("UPDATE items SET title=?,parent_id=?,status=?,due=?,mode=?,query=? WHERE id=? AND kind=? RETURNING coalesce(archived_at,'')", i.Title, i.Parent, i.Status, i.Due, i.Mode, i.Query, i.ID, i.Kind).Scan(&i.Archived)
	}
	if err != nil {
		return Item{}, err
	}
	return i, tx.Commit()
}
func (s Store) archive(a Archive) (Archive, error) {
	err := s.QueryRow("UPDATE items SET archived_at=CASE WHEN ? THEN coalesce(archived_at,?) END WHERE id=? RETURNING id", a.Archived, time.Now().UTC().Format(time.RFC3339Nano), a.ID).Scan(&a.ID)
	return a, err
}
