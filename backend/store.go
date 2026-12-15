package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	_ "github.com/mattn/go-sqlite3"
	"slices"
	"strconv"
	"strings"
	"time"
)

type Todo struct {
	Title string `json:"title"`
	Done  bool   `json:"done"`
}
type Item struct {
	Body        string   `json:"body,omitempty" jsonschema:"Issue description in plain text"`
	Todos       []Todo   `json:"todos,omitempty" jsonschema:"Ordered issue checklist, independent of status and subissues"`
	BoardOrder  int      `json:"board_order,omitempty" jsonschema:"Read-only kanban position"`
	ID          int64    `json:"id,omitempty"`
	Kind        string   `json:"kind" jsonschema:"initiative, project, issue or view"`
	Title       string   `json:"title"`
	Parent      int64    `yaml:"parent_id" json:"parent_id,omitempty" jsonschema:"Project belongs to initiative. Issue belongs to project or issue. 0 for root."`
	Tags        []string `json:"tags,omitempty" jsonschema:"Issue tags without whitespace or commas"`
	Status      string   `json:"status,omitempty" jsonschema:"backlog, todo, in_progress, waiting or done"`
	Due         string   `json:"due,omitempty" jsonschema:"YYYY-MM-DD or empty"`
	Mode        string   `json:"mode,omitempty" jsonschema:"list, kanban or schedule for views"`
	Query       string   `json:"query,omitempty" jsonschema:"Space separated title terms, status:todo, tag:design, under:ID, due:YYYY-MM-DD, archived:true for views"`
	CreatedAt   string   `json:"created_at,omitempty" jsonschema:"Read-only issue creation timestamp in UTC"`
	CompletedAt string   `json:"completed_at,omitempty" jsonschema:"Read-only issue completion timestamp in UTC"`
	Archived    string   `json:"archived_at,omitempty"`
}
type Filter struct {
	Kind  string `json:"kind,omitempty"`
	ID    int64  `json:"id,omitempty"`
	Query string `json:"query,omitempty" jsonschema:"Space separated title terms, status:todo, tag:design, under:ID, due:YYYY-MM-DD, archived:true or archived:all. Default active."`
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
	if err := migrate(db, migrations); err != nil {
		db.Close()
		return Store{}, err
	}
	return Store{db}, nil
}
func (s Store) list(f Filter) ([]Item, error) {
	rows, err := s.Query(`SELECT body,todos,coalesce(board_order,0),id,kind,title,parent_id,status,due,mode,query,coalesce(archived_at,''),
 coalesce(created_at,''),coalesce(completed_at,''),
 coalesce((SELECT group_concat(tag,' ') FROM issue_tags WHERE issue_id=items.id),'') FROM items ORDER BY id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var all []Item
	parents := map[int64]int64{}
	for rows.Next() {
		var i Item
		var tags, todos string
		if err := rows.Scan(&i.Body, &todos, &i.BoardOrder, &i.ID, &i.Kind, &i.Title, &i.Parent, &i.Status, &i.Due, &i.Mode, &i.Query, &i.Archived, &i.CreatedAt, &i.CompletedAt, &tags); err != nil {
			return nil, err
		}
		if err := json.Unmarshal([]byte(todos), &i.Todos); err != nil {
			return nil, err
		}
		i.Tags = strings.Fields(tags)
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
		case "tag":
			if !slices.Contains(i.Tags, v) {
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
	tx, err := s.Begin()
	if err != nil {
		return Item{}, err
	}
	defer tx.Rollback()
	saved, err := saveItem(tx, i, time.Now().UTC())
	if err != nil {
		return Item{}, err
	}
	return saved, tx.Commit()
}
func saveItem(tx *sql.Tx, i Item, at time.Time) (Item, error) {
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
		if !validStatus(i.Status) {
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
	if (len(i.Tags) > 0 || len(i.Todos) > 0 || i.Body != "") && i.Kind != "issue" {
		return Item{}, invalid
	}
	for _, tag := range i.Tags {
		if tag == "" || strings.ContainsAny(tag, ",、，\x00") || strings.Join(strings.Fields(tag), "") != tag {
			return Item{}, errors.New("タグには空白やカンマを使えません")
		}
	}
	for n := range i.Todos {
		i.Todos[n].Title = strings.TrimSpace(i.Todos[n].Title)
		if i.Todos[n].Title == "" {
			return Item{}, errors.New("Todoのタイトルを入力してください")
		}
	}
	todos := "[]"
	if len(i.Todos) > 0 {
		encoded, err := json.Marshal(i.Todos)
		if err != nil {
			return Item{}, err
		}
		todos = string(encoded)
	}
	slices.Sort(i.Tags)
	i.Tags = slices.Compact(i.Tags)
	var err error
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
	now := at.UTC().Format(time.RFC3339Nano)
	if i.ID == 0 {
		i.BoardOrder = 0
		i.Archived, i.CreatedAt, i.CompletedAt = "", "", ""
		if i.Kind == "issue" {
			i.CreatedAt = now
			if i.Status == "done" {
				i.CompletedAt = now
			}
		}
		err = tx.QueryRow(`INSERT INTO items(body,todos,kind,title,parent_id,status,due,mode,query,created_at,completed_at)
 VALUES(?,?,?,?,?,?,?,?,?,nullif(?,''),nullif(?,'')) RETURNING id`, i.Body, todos, i.Kind, i.Title, i.Parent, i.Status, i.Due, i.Mode, i.Query, i.CreatedAt, i.CompletedAt).Scan(&i.ID)
	} else {
		err = tx.QueryRow(`UPDATE items SET title=?,parent_id=?,status=?,due=?,mode=?,query=?,body=?,todos=?,board_order=CASE WHEN status=? THEN board_order END,
 completed_at=CASE WHEN ?!='done' THEN NULL WHEN status='done' THEN completed_at ELSE ? END
 WHERE id=? AND kind=? RETURNING coalesce(board_order,0),coalesce(archived_at,''),coalesce(created_at,''),coalesce(completed_at,'')`,
			i.Title, i.Parent, i.Status, i.Due, i.Mode, i.Query, i.Body, todos, i.Status, i.Status, now, i.ID, i.Kind).Scan(&i.BoardOrder, &i.Archived, &i.CreatedAt, &i.CompletedAt)
	}
	if err != nil {
		return Item{}, err
	}
	if i.Kind == "issue" {
		if _, err := tx.Exec("DELETE FROM issue_tags WHERE issue_id=?", i.ID); err != nil {
			return Item{}, err
		}
		for _, tag := range i.Tags {
			if _, err := tx.Exec("INSERT INTO issue_tags(issue_id,tag) VALUES(?,?)", i.ID, tag); err != nil {
				return Item{}, err
			}
		}
	}
	return i, nil
}
func (s Store) archive(a Archive) (Archive, error) {
	err := s.QueryRow("UPDATE items SET archived_at=CASE WHEN ? THEN coalesce(archived_at,?) END WHERE id=? RETURNING id", a.Archived, time.Now().UTC().Format(time.RFC3339Nano), a.ID).Scan(&a.ID)
	return a, err
}
