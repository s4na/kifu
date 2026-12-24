package app

import (
	"bytes"
	_ "embed"
	"errors"
	"fmt"
	"time"

	"github.com/s4na/kifu/internal/comment"
	commentstore "github.com/s4na/kifu/internal/comment/store"
	"github.com/s4na/kifu/internal/item"
	itemstore "github.com/s4na/kifu/internal/item/store"
	"github.com/s4na/kifu/internal/review"
	reviewstore "github.com/s4na/kifu/internal/review/store"
	"go.yaml.in/yaml/v3"
)

//go:embed demo.yaml
//declscope:shared // Demo setup and date refresh use the same fixture.
var demoYAML []byte

// CLI commands start a new process for each operation. Check and seed
// under the same write lock so a second command never replaces edits.
func (s Services) SeedDemoIfEmpty() error {
	now := demoNow()
	if err := s.loadDemo(demoData(now), false); err != nil {
		return err
	}
	return s.refreshDemoDates(now)
}

func (s Services) loadDemo(data []byte, reset bool) error {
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
		Reviews []struct {
			review.NewReview `yaml:",inline"`
			Answer           string
			Reason           string
		} `yaml:"reviews"`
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
		if _, err := tx.Exec("DROP TABLE IF EXISTS demo_day;DELETE FROM calendars;DELETE FROM temporary_groups;DELETE FROM nicknames;DELETE FROM scoped_views;DELETE FROM item_undo;DELETE FROM activity;DELETE FROM sprint_settings; INSERT INTO sprint_settings(id) VALUES(1); DELETE FROM reviews; DELETE FROM comments; DELETE FROM issue_tags; DELETE FROM items"); err != nil {
			return err
		}
	}
	for n, record := range seed.Items {
		if record.ID != int64(n+1) {
			return fmt.Errorf("demo.yaml: expected id %d", n+1)
		}
		record.ID = 0
		saved, err := itemstore.SaveAt(tx, record, seed.CreatedAt)
		if err != nil {
			return fmt.Errorf("demo.yaml item %d: %w", n+1, err)
		}
		if record.CompletedAt != "" {
			completed, err := time.Parse(time.RFC3339Nano, record.CompletedAt)
			if err != nil || record.Kind != "issue" || record.Status != "done" || completed.Before(seed.CreatedAt) {
				return fmt.Errorf("demo.yaml item %d: invalid completed_at", saved.ID)
			}
			if _, err := tx.Exec("UPDATE items SET completed_at=? WHERE id=?", completed.UTC().Format(time.RFC3339Nano), saved.ID); err != nil {
				return err
			}
		}
		if record.Archived != "" {
			if _, err := tx.Exec("UPDATE items SET archived_at=? WHERE id=?", record.Archived, saved.ID); err != nil {
				return err
			}
		}
		if saved.ID != int64(n+1) {
			return fmt.Errorf("unexpected demo id %d", saved.ID)
		}
	}
	for n, c := range seed.Comments {
		_, err := commentstore.Import(tx, c, seed.CreatedAt.Add(time.Duration(n+1)*15*time.Minute))
		if err != nil {
			return fmt.Errorf("demo.yaml comment %d: %w", n+1, err)
		}
	}
	for n, input := range seed.Reviews {
		at := seed.CreatedAt.Add(time.Duration(n+1) * time.Hour)
		saved, err := reviewstore.Import(tx, input.NewReview, at)
		if err == nil && input.Answer != "" {
			_, err = tx.Exec("UPDATE reviews SET answer=?,reason=?,answered_at=? WHERE id=?", input.Answer, input.Reason, at.Add(15*time.Minute).Format(time.RFC3339Nano), saved.ID)
		}
		if err != nil {
			return fmt.Errorf("demo.yaml review %d: %w", n+1, err)
		}
	}
	// Seed the timeline from the actual demo records, without fabricating undo slots.
	if _, err := tx.Exec(`INSERT INTO activity(created_at,source,action,item_id,kind,title,related_id,fields,from_status,to_status)
 SELECT event.at,'web',event.action,i.id,i.kind,i.title,event.related_id,'','',''
 FROM (
 SELECT created_at AS at,'comment' AS action,item_id,id AS related_id FROM comments
 UNION ALL SELECT created_at,'review',issue_id,id FROM reviews
 UNION ALL SELECT answered_at,'answer',issue_id,id FROM reviews WHERE answered_at IS NOT NULL
 UNION ALL SELECT archived_at,'archive',id,0 FROM items WHERE archived_at IS NOT NULL
 ) event JOIN items i ON i.id=event.item_id ORDER BY event.at,event.related_id`); err != nil {
		return err
	}
	return tx.Commit()
}

func (s Services) ResetDemo() error { return s.loadDemo(demoData(demoNow()), true) }
