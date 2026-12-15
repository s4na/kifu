package store

import (
	"bytes"
	_ "embed"
	"errors"
	"fmt"
	"time"

	"github.com/s4na/kifu/internal/item"
	"go.yaml.in/yaml/v3"
)

//go:embed demo.yaml
var demoYAML []byte

func (s Store) resetDemo(data []byte) error {
	var seed struct {
		CreatedAt time.Time    `yaml:"created_at"`
		Comments  []NewComment `yaml:"comments"`
		Items     []item.Item  `yaml:"items"`
	}
	decoder := yaml.NewDecoder(bytes.NewReader(data))
	decoder.KnownFields(true)
	if err := decoder.Decode(&seed); err != nil {
		return fmt.Errorf("demo.yaml: %w", err)
	}
	if len(seed.Items) == 0 || seed.CreatedAt.IsZero() {
		return errors.New("demo.yaml requires created_at and items")
	}
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec("DELETE FROM comments; DELETE FROM issue_tags; DELETE FROM items"); err != nil {
		return err
	}
	for n, item := range seed.Items {
		if item.ID != int64(n+1) {
			return fmt.Errorf("demo.yaml: expected id %d", n+1)
		}
		item.ID = 0
		saved, err := saveItem(tx, item, seed.CreatedAt)
		if err != nil {
			return fmt.Errorf("demo.yaml item %d: %w", n+1, err)
		}
		if saved.ID != int64(n+1) {
			return fmt.Errorf("unexpected demo id %d", saved.ID)
		}
	}
	for n, c := range seed.Comments {
		if _, err := insertComment(tx, c, seed.CreatedAt.Add(time.Duration(n+1)*15*time.Minute)); err != nil {
			return fmt.Errorf("demo.yaml comment %d: %w", n+1, err)
		}
	}
	return tx.Commit()
}

func (s Store) ResetDemo() error { return s.resetDemo(demoYAML) }
