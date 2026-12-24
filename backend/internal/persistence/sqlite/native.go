//go:build !js

package sqlite

import (
	"crypto/rand"
	"database/sql"
	"strings"

	"github.com/mattn/go-sqlite3"
)

// Match view.Query's Unicode case folding before applying the page limit.
//
//nolint:gochecknoinits // Register the named database/sql driver once per process.
func init() {
	sql.Register("kifu-sqlite", &sqlite3.SQLiteDriver{ConnectHook: func(conn *sqlite3.SQLiteConn) error {
		id := rand.Text()
		if err := conn.RegisterFunc("kifu_connection", func() string { return id }, true); err != nil {
			return err
		}
		if err := conn.RegisterFunc("kifu_lower", strings.ToLower, true); err != nil {
			return err
		}
		return conn.RegisterFunc("kifu_sort", sortKey, true)
	}})
}
