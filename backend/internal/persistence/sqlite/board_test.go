package sqlite

import (
	"database/sql"
	"errors"
	"fmt"
	"path/filepath"
	"testing"
	"testing/fstest"

	"github.com/s4na/kifu/internal/domain/issue"
	"github.com/s4na/kifu/internal/domain/item"
	"github.com/s4na/kifu/internal/domain/view"
)

func TestMigrationUpgradeAndRollback(t *testing.T) {
	db, err := sql.Open("sqlite3", filepath.Join(t.TempDir(), "legacy.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	initial, err := migrations.ReadFile("migrations/001_initial.sql")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(string(initial)); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`INSERT INTO items(kind,title,parent_id,status,due,mode,query) VALUES('issue','既存',0,'todo','','','')`); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if err := migrate(db, migrations); err != nil {
			t.Fatal(err)
		}
	}
	rows, err := (DB{db: db}).ListItems(item.Search{Query: view.Parse("")})
	if err != nil || len(rows) != 1 || rows[0].Title != "既存" || rows[0].Version != 1 || len(rows[0].Todos) != 0 || rows[0].Body != "" {
		t.Fatal(rows, err)
	}
	files := fstest.MapFS{}
	entries, err := migrations.ReadDir("migrations")
	if err != nil {
		t.Fatal(err)
	}
	for _, e := range entries {
		path := "migrations/" + e.Name()
		data, err := migrations.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		files[path] = &fstest.MapFile{Data: data}
	}
	files[fmt.Sprintf("migrations/%03d_fail.sql", len(entries)+1)] = &fstest.MapFile{Data: []byte("ALTER TABLE items ADD COLUMN transient TEXT; SELECT * FROM missing_table;")}
	if err := migrate(db, files); err == nil {
		t.Fatal("invalid SQL accepted")
	}
	var count int
	if err := db.QueryRow("SELECT count(*) FROM pragma_table_info('items') WHERE name='transient'").Scan(&count); err != nil || count != 0 {
		t.Fatal("partial migration", count, err)
	}
	if err := migrate(db, migrations); err != nil {
		t.Fatal(err)
	}
}

func TestTodoAndBoardMove(t *testing.T) {
	path := filepath.Join(t.TempDir(), "board.db")
	s, err := openTest(path)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	record := item.Item{Kind: "issue", Status: "todo", Title: "作業", Body: "一行目\n二行目", Todos: []issue.Todo{{Title: "確認"}}}
	a, err := s.Items.Save(record)
	if err != nil {
		t.Fatal(err)
	}
	b, err := s.Items.Save(record)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.Board.CheckTodo(issue.TodoCheck{ID: a.ID, Version: a.Version, Title: "古い項目", Done: true}); err == nil {
		t.Fatal("stale check accepted")
	}
	checked, err := s.Board.CheckTodo(issue.TodoCheck{ID: a.ID, Version: a.Version, Title: "確認", Done: true})
	if err != nil || checked.Version != a.Version+1 {
		t.Fatal(checked, err)
	}
	if _, err := s.Items.Save(a); !errors.Is(err, item.ErrConflict) {
		t.Fatal("stale edit after check", err)
	}
	if _, err := s.Board.CheckTodo(issue.TodoCheck{ID: a.ID, Version: a.Version, Title: "確認", Done: false}); !errors.Is(err, item.ErrConflict) {
		t.Fatal("stale check", err)
	}
	moved, err := s.Board.Move(issue.Move{ID: b.ID, Version: b.Version, Status: "todo", Before: a.ID})
	if err != nil || moved.Version != b.Version+1 {
		t.Fatal(moved, err)
	}
	if _, err := s.Board.Move(issue.Move{ID: b.ID, Version: b.Version, Status: "done"}); !errors.Is(err, item.ErrConflict) {
		t.Fatal("stale move", err)
	}
	rows, err := s.Items.List(item.Filter{})
	if err != nil || len(rows) != 2 || rows[0].BoardOrder <= rows[1].BoardOrder || !rows[0].Todos[0].Done || rows[0].Status != "todo" {
		t.Fatal(rows, err)
	}
	if _, err := s.Board.Move(issue.Move{ID: a.ID, Version: checked.Version, Status: "done"}); err != nil {
		t.Fatal(err)
	}
	rows, err = s.Items.List(item.Filter{ID: a.ID})
	if err != nil || len(rows) != 1 || rows[0].CompletedAt == "" || rows[0].Status != "done" || rows[0].Body != record.Body || !rows[0].Todos[0].Done {
		t.Fatal(rows, err)
	}
	if _, err := s.Board.Move(issue.Move{ID: a.ID, Version: rows[0].Version, Status: "todo"}); err != nil {
		t.Fatal(err)
	}
	rows, err = s.Items.List(item.Filter{ID: a.ID})
	if err != nil || len(rows) != 1 || rows[0].CompletedAt != "" {
		t.Fatal(rows, err)
	}
}
