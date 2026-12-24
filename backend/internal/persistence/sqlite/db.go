package sqlite

import (
	"context"
	"database/sql"
	"fmt"
	"regexp"
	"strings"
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

func Open(path string) (DB, error) {
	db, err := sql.Open("kifu-sqlite", path+"?_foreign_keys=on&_busy_timeout=5000&_txlock=immediate&_journal_mode=WAL")
	if err != nil {
		return DB{}, err
	}
	db.SetMaxOpenConns(1)
	if err := migrate(db, migrations); err != nil {
		_ = db.Close()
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
//
//declscope:shared // Native and WASM drivers register the same sorting function.
func sortKey(value string) string {
	return digits.ReplaceAllStringFunc(strings.ToLower(value), func(run string) string {
		n := strings.TrimLeft(run, "0")
		return fmt.Sprintf("%010d%s", len(n), n)
	})
}

// ConnectionVersion samples one connection in one statement. SQLite's data_version
// only tracks other connections, and both counters restart on reconnect.
func (s DB) ConnectionVersion(ctx context.Context) string {
	var version string
	if s.DB != nil {
		_ = s.QueryRowContext(ctx, "SELECT kifu_connection() || ':' || data_version || ':' || total_changes() FROM pragma_data_version").Scan(&version)
	}
	return version
}
