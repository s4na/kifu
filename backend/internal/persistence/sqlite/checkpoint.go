package sqlite

import (
	"database/sql"
	"errors"
)

func CheckSnapshot(path string) error {
	db, err := sql.Open("sqlite3", path+"?mode=rw")
	if err != nil {
		return err
	}
	defer db.Close()
	var ok string
	if err := db.QueryRow("PRAGMA integrity_check").Scan(&ok); err != nil {
		return err
	}
	if ok != "ok" {
		return errors.New("バックアップの整合性を確認できません")
	}
	if _, err := db.Exec("SELECT id,kind,title FROM items LIMIT 1"); err != nil {
		return err
	}
	return migrate(db, migrations)
}

func Checkpoint(path string) error {
	db, err := sql.Open("sqlite3", path+"?mode=rw&_busy_timeout=5000")
	if err != nil {
		return err
	}
	defer db.Close()
	var busy, total, done int
	if err := db.QueryRow("PRAGMA wal_checkpoint(TRUNCATE)").Scan(&busy, &total, &done); err != nil {
		return err
	}
	if busy != 0 {
		return errors.New("データベースが使用中です")
	}
	return nil
}
