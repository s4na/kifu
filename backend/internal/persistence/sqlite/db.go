package sqlite

import (
	"database/sql"
	"fmt"
	"regexp"
	"strings"

	"github.com/mattn/go-sqlite3"
)

type DB struct {
	*sql.DB
	source  string
	Publish func(any)
	Actor   string
}

type Tx struct {
	*sql.Tx
	Source string
	Emit   func(any)
	Actor  string
}

func (s DB) WithSource(source string) DB { s.source = source; return s }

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
	return DB{DB: db, source: "web"}, nil
}

func (s DB) Write(fn func(Tx) error) error {
	tx, err := s.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var events []any
	t := Tx{Tx: tx, Source: s.source, Actor: s.Actor}
	if s.Publish != nil {
		t.Emit = func(event any) { events = append(events, event) }
	}
	if err := fn(t); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	for _, event := range events {
		s.Publish(event)
	}
	return nil
}

var digits = regexp.MustCompile(`[0-9]+`)

// Sort numbered titles such as 作業2 before 作業10 without converting long IDs to ints.
func sortKey(value string) string {
	return digits.ReplaceAllStringFunc(strings.ToLower(value), func(run string) string {
		n := strings.TrimLeft(run, "0")
		return fmt.Sprintf("%010d%s", len(n), n)
	})
}
