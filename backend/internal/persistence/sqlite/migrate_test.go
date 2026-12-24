package sqlite_test

import (
	"database/sql"
	"fmt"
	"path/filepath"
	"testing"
	"testing/fstest"

	"github.com/s4na/kifu/internal/item"
	itemstore "github.com/s4na/kifu/internal/item/store"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

func TestMigrationUpgradeAndRollback(t *testing.T) {
	db, err := sql.Open("sqlite3", filepath.Join(t.TempDir(), "legacy.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	initial, err := sqlite.Migrations.ReadFile("migrations/001_initial.sql")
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
		if err := sqlite.Migrate(db, sqlite.Migrations); err != nil {
			t.Fatal(err)
		}
	}
	rows, err := item.New((&itemstore.Repository{DB: sqlite.DB{DB: db}}).Ports()).List(item.Filter{})
	if err != nil || len(rows) != 1 || rows[0].Title != "既存" || rows[0].Version != 1 || len(rows[0].Todos) != 0 || rows[0].Body != "" {
		t.Fatal(rows, err)
	}
	files := fstest.MapFS{}
	entries, err := sqlite.Migrations.ReadDir("migrations")
	if err != nil {
		t.Fatal(err)
	}
	for _, e := range entries {
		path := "migrations/" + e.Name()
		data, err := sqlite.Migrations.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		files[path] = &fstest.MapFile{Data: data}
	}
	files[fmt.Sprintf("migrations/%03d_fail.sql", len(entries)+1)] = &fstest.MapFile{Data: []byte("ALTER TABLE items ADD COLUMN transient TEXT; SELECT * FROM missing_table;")}
	if err := sqlite.Migrate(db, files); err == nil {
		t.Fatal("invalid SQL accepted")
	}
	var count int
	if err := db.QueryRow("SELECT count(*) FROM pragma_table_info('items') WHERE name='transient'").Scan(&count); err != nil || count != 0 {
		t.Fatal("partial migration", count, err)
	}
	if err := sqlite.Migrate(db, sqlite.Migrations); err != nil {
		t.Fatal(err)
	}
}

func TestUpgradeManualOrder(t *testing.T) {
	db, err := sql.Open("sqlite3", filepath.Join(t.TempDir(), "order.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	previous := fstest.MapFS{}
	entries, err := sqlite.Migrations.ReadDir("migrations")
	if err != nil {
		t.Fatal(err)
	}
	for _, entry := range entries[:23] {
		path := "migrations/" + entry.Name()
		data, err := sqlite.Migrations.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		previous[path] = &fstest.MapFile{Data: data}
	}
	if err := sqlite.Migrate(db, previous); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`INSERT INTO items(kind,title,parent_id,status,due,mode,query,list_order) VALUES
 ('project','P',0,'','','','',2),('project','Q',0,'','','','',1),
 ('issue','A',1,'todo','','','',4),('issue','B',1,'todo','','','',3)`); err != nil {
		t.Fatal(err)
	}
	if err := sqlite.Migrate(db, sqlite.Migrations); err != nil {
		t.Fatal(err)
	}
	s := item.New((&itemstore.Repository{DB: sqlite.DB{DB: db}}).Ports())
	for b, want := range map[item.Browse]string{
		{Mode: "navigation"}: "QP", {Mode: "list"}: "BA", {Mode: "list", Scope: "project:1", Query: "under:1"}: "AB",
	} {
		page, err := s.Browse(t.Context(), b)
		if err != nil || len(page.Items) != 2 || page.Items[0].Title+page.Items[1].Title != want {
			t.Fatal(b, page, err)
		}
	}
}
