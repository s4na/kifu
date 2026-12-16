package sqlite

import (
	"database/sql"
	"encoding/json"
	"strings"

	"github.com/mattn/go-sqlite3"
	"github.com/s4na/kifu/internal/domain/directory"
	"github.com/s4na/kifu/internal/domain/issue"
	"github.com/s4na/kifu/internal/domain/item"
)

type DB struct {
	db        *sql.DB
	teams     []string
	members   map[string][]string
	source    string
	actor     string
	directory directory.Directory
}
type writer struct {
	*sql.Tx
	source    string
	actor     string
	directory directory.Directory
}

func (s DB) Close() error { return s.db.Close() }

// Match view.Query's Unicode case folding before applying the page limit.
func init() {
	sql.Register("kifu-sqlite", &sqlite3.SQLiteDriver{ConnectHook: func(conn *sqlite3.SQLiteConn) error {
		if err := conn.RegisterFunc("kifu_lower", strings.ToLower, true); err != nil {
			return err
		}
		return conn.RegisterFunc("kifu_sort", sortKey, true)
	}})
}

func Open(path string) (DB, error) {
	db, err := sql.Open("kifu-sqlite", path+"?_foreign_keys=on&_busy_timeout=5000&_txlock=immediate&_journal_mode=WAL")
	if err != nil {
		return DB{}, err
	}
	db.SetMaxOpenConns(1)
	if err := migrate(db, migrations); err != nil {
		db.Close()
		return DB{}, err
	}
	return DB{db: db, source: "web"}, nil
}

func (s DB) write(fn func(writer) error) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := fn(writer{Tx: tx, source: s.source, actor: s.actor, directory: s.directory}); err != nil {
		return err
	}
	return tx.Commit()
}

func (s DB) WriteItem(fn func(item.Writer) error) error {
	return s.write(func(tx writer) error { return fn(tx) })
}

func (s DB) WriteBoard(fn func(issue.BoardWriter) error) error {
	return s.write(func(tx writer) error { return fn(tx) })
}

func (tx writer) IssueState(id int64) (issue.State, error) {
	var state issue.State
	var rows string
	err := tx.QueryRow("SELECT assignments,status,coalesce(completed_at,'') FROM items WHERE id=? AND kind='issue'", id).Scan(&rows, &state.Status, &state.CompletedAt)
	if err == nil {
		err = json.Unmarshal([]byte(rows), &state.Assignments)
	}
	return state, err
}
