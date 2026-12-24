package sqlite_test

import (
	"path/filepath"
	"slices"
	"testing"

	"github.com/s4na/kifu/internal/persistence/sqlite"
)

func TestWriteCommitAndRollback(t *testing.T) {
	path := filepath.Join(t.TempDir(), "contract.db")
	db, err := sqlite.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if _, err := db.Exec("CREATE TABLE sample (id INTEGER PRIMARY KEY, body TEXT NOT NULL)"); err != nil {
		t.Fatal(err)
	}
	var events []string
	db.Publish = func(v any) { events = append(events, v.(string)) }
	write := func(body string, fail bool) error {
		return db.Write(func(tx sqlite.Tx) error {
			if _, err := tx.Exec("INSERT OR REPLACE INTO sample VALUES(1, ?)", body); err != nil {
				return err
			}
			tx.Emit(body)
			if fail {
				_, err := tx.Exec("INSERT INTO sample VALUES(2, NULL)")
				return err
			}
			return nil
		})
	}
	const original = "日本語🍊\n2行目"
	if err := write(original, false); err != nil {
		t.Fatal(err)
	}
	if err := write("取り消し", true); err == nil {
		t.Fatal("NULL accepted")
	}
	if !slices.Equal(events, []string{original}) {
		t.Fatalf("published %q", events)
	}
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	reopened, err := sqlite.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer reopened.Close()
	var body string
	if err := reopened.QueryRow("SELECT body FROM sample WHERE id=1").Scan(&body); err != nil || body != original {
		t.Fatal(body, err)
	}
}
