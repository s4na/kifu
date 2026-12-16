package sqlite

import (
	"bytes"
	_ "embed"
	"errors"
	"fmt"
	"time"

	"github.com/s4na/kifu/internal/domain/comment"
	"github.com/s4na/kifu/internal/domain/item"
	"github.com/s4na/kifu/internal/domain/review"
	"go.yaml.in/yaml/v3"
)

//go:embed demo.yaml
var demoYAML []byte

// CLI commands start a new process for each operation. Check and seed
// under the same write lock so a second command never replaces edits.
func (s DB) SeedDemoIfEmpty() error {
	return s.loadDemo(demoYAML, false)
}

func (s DB) resetDemo(data []byte) error {
	return s.loadDemo(data, true)
}

func (s DB) loadDemo(data []byte, reset bool) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if !reset {
		var populated bool
		if err := tx.QueryRow("SELECT EXISTS(SELECT 1 FROM items)").Scan(&populated); err != nil || populated {
			return err
		}
	}
	var seed struct {
		Reviews   []review.NewReview   `yaml:"reviews"`
		CreatedAt time.Time            `yaml:"created_at"`
		Comments  []comment.NewComment `yaml:"comments"`
		Items     []item.Item          `yaml:"items"`
	}
	decoder := yaml.NewDecoder(bytes.NewReader(data))
	decoder.KnownFields(true)
	if err := decoder.Decode(&seed); err != nil {
		return fmt.Errorf("demo.yaml: %w", err)
	}
	if len(seed.Items) == 0 || seed.CreatedAt.IsZero() {
		return errors.New("demo.yaml requires created_at and items")
	}
	if reset {
		if _, err := tx.Exec("DELETE FROM item_undo;DELETE FROM activity;DELETE FROM sprint_settings; INSERT INTO sprint_settings(id) VALUES(1); DELETE FROM reviews; DELETE FROM comments; DELETE FROM issue_tags; DELETE FROM items"); err != nil {
			return err
		}
	}
	for n, record := range seed.Items {
		if record.ID != int64(n+1) {
			return fmt.Errorf("demo.yaml: expected id %d", n+1)
		}
		record.ID = 0
		saved, err := item.SaveAt(writer{Tx: tx}, record, seed.CreatedAt)
		if err != nil {
			return fmt.Errorf("demo.yaml item %d: %w", n+1, err)
		}
		if saved.ID != int64(n+1) {
			return fmt.Errorf("unexpected demo id %d", saved.ID)
		}
	}
	for n, c := range seed.Comments {
		prepared, err := comment.Prepare(c, seed.CreatedAt.Add(time.Duration(n+1)*15*time.Minute))
		if err == nil {
			_, err = insertComment(tx, prepared)
		}
		if err != nil {
			return fmt.Errorf("demo.yaml comment %d: %w", n+1, err)
		}
	}
	for n, input := range seed.Reviews {
		prepared, err := review.Prepare(input, seed.CreatedAt.Add(time.Duration(n+1)*time.Hour), nil)
		if err == nil {
			_, err = insertReview(tx, prepared)
		}
		if err != nil {
			return fmt.Errorf("demo.yaml review %d: %w", n+1, err)
		}
	}
	return tx.Commit()
}

func (s DB) ResetDemo() error { return s.resetDemo(demoYAML) }
