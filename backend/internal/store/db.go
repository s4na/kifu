package store

import (
	"database/sql"

	_ "github.com/mattn/go-sqlite3"
)

type Store struct {
	db       *sql.DB
	Items    Items
	Board    Board
	Comments Comments
}

type Items struct{ db *sql.DB }
type Board struct{ db *sql.DB }
type Comments struct{ db *sql.DB }

func (s Store) Close() error { return s.db.Close() }
func Open(path string) (Store, error) {
	db, err := sql.Open("sqlite3", path+"?_busy_timeout=5000&_txlock=immediate&_journal_mode=WAL")
	if err != nil {
		return Store{}, err
	}
	db.SetMaxOpenConns(1)
	if err := migrate(db, migrations); err != nil {
		db.Close()
		return Store{}, err
	}
	return Store{db: db, Items: Items{db}, Board: Board{db}, Comments: Comments{db}}, nil
}
