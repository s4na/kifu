package backup

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/s4na/kifu/internal/app"
	"github.com/s4na/kifu/internal/domain/item"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

func TestBackup(t *testing.T) {
	s := Store{Dir: t.TempDir()}
	lock, err := s.Lock(false)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.Lock(true); err == nil {
		t.Fatal("concurrent restore")
	}
	path := filepath.Join(s.Dir, filename)
	db, err := sqlite.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	a := app.New(db)
	task, err := a.Items.Save(item.Item{Kind: "issue", Title: "初版"})
	if err != nil {
		t.Fatal(err)
	}
	file := filepath.Join(s.Dir, "images/issues/12345678-1234-4567-8000-000000000001.png")
	if err := os.MkdirAll(filepath.Dir(file), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(file, []byte("example"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := s.Daily(); err != nil {
		t.Fatal(err)
	}
	task.Title = "変更後"
	if _, err := a.Items.Save(task); err != nil {
		t.Fatal(err)
	}
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(file); err != nil {
		t.Fatal(err)
	}
	lock.Close()
	lock, err = s.Lock(true)
	if err != nil {
		t.Fatal(err)
	}
	defer lock.Close()
	list, err := s.List()
	if err != nil || len(list) != 1 {
		t.Fatal(list, err)
	}
	if _, err := s.Restore("../bad"); err == nil {
		t.Fatal("unsafe name")
	}
	previous, err := s.Restore(list[0])
	if err != nil {
		t.Fatal(err)
	}
	verify := func(title string) {
		db, err := sqlite.Open(path)
		if err != nil {
			t.Fatal(err)
		}
		defer db.Close()
		current, err := app.New(db).Items.Get("issue", task.ID)
		if err != nil || current.Title != title {
			t.Fatal(current, err)
		}
	}
	verify("初版")
	if b, err := os.ReadFile(file); err != nil || string(b) != "example" {
		t.Fatal(err)
	}
	if _, err := s.Restore(previous); err != nil {
		t.Fatal(err)
	}
	verify("変更後")
}
