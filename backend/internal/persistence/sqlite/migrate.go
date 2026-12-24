package sqlite

import (
	"database/sql"
	"embed"
	"fmt"
	"io/fs"
	"regexp"
	"strconv"
)

//go:embed migrations/*.sql
//declscope:shared // Migration tests verify the production migration sequence.
var migrations embed.FS

//declscope:shared // Integration tests exercise the production migration runner.
func migrate(db *sql.DB, files fs.FS) error {
	entries, err := fs.ReadDir(files, "migrations")
	if err != nil {
		return err
	}
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err = tx.Exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
 version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`); err != nil {
		return err
	}
	// Releases through 0.4 used PRAGMA user_version for the timestamp migration.
	var legacy int
	if err = tx.QueryRow("PRAGMA user_version").Scan(&legacy); err != nil {
		return err
	}
	if legacy == 1 {
		if _, err = tx.Exec("INSERT OR IGNORE INTO schema_migrations(version) VALUES (1)"); err != nil {
			return err
		}
	}
	var last, count int
	if err = tx.QueryRow("SELECT coalesce(max(version),0),count(*) FROM schema_migrations").Scan(&last, &count); err != nil {
		return err
	}
	if last != count {
		return fmt.Errorf("incomplete schema migration history")
	}
	pattern := regexp.MustCompile(`^([0-9]{3})_[a-z0-9_]+\.sql$`)
	for n, entry := range entries {
		match := pattern.FindStringSubmatch(entry.Name())
		if match == nil {
			return fmt.Errorf("invalid migration: %s", entry.Name())
		}
		v, _ := strconv.Atoi(match[1])
		if v != n+1 {
			return fmt.Errorf("expected migration %03d, got %s", n+1, entry.Name())
		}
		if v <= last {
			continue
		}
		script, err := fs.ReadFile(files, "migrations/"+entry.Name())
		if err != nil {
			return err
		}
		if _, err := tx.Exec(string(script)); err != nil {
			return fmt.Errorf("%s: %w", entry.Name(), err)
		}
		if _, err := tx.Exec("INSERT INTO schema_migrations(version) VALUES (?)", v); err != nil {
			return err
		}
	}
	if last > len(entries) {
		return fmt.Errorf("database schema %d is newer than this build", last)
	}
	return tx.Commit()
}
