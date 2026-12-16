package issue

import (
	"errors"
	"slices"
	"strings"
	"time"
)

type Todo struct {
	Title string `json:"title"`
	Done  bool   `json:"done"`
}

func Statuses() []string {
	return []string{"backlog", "todo", "in_progress", "waiting", "done"}
}

func ValidStatus(status string) bool { return slices.Contains(Statuses(), status) }

func AllowsParent(kind string) bool { return kind == "issue" || kind == "project" }

func ValidDue(due string) bool {
	if due == "" {
		return true
	}
	_, err := time.Parse(time.DateOnly, due)
	return err == nil
}

func NormalizeDetails(tags []string, todos []Todo) ([]string, error) {
	for _, tag := range tags {
		if tag == "" || strings.ContainsAny(tag, ",、，\x00") || strings.Join(strings.Fields(tag), "") != tag {
			return nil, errors.New("タグには空白やカンマを使えません")
		}
	}
	for n := range todos {
		todos[n].Title = strings.TrimSpace(todos[n].Title)
		if todos[n].Title == "" {
			return nil, errors.New("Todoのタイトルを入力してください")
		}
	}
	slices.Sort(tags)

	return slices.Compact(tags), nil
}

// State is read inside the same transaction that writes the new status.
type State struct {
	Status, CompletedAt string
	Assignments         []Assignment
}

func (previous State) CompletionTime(next string, at time.Time) string {
	if next != "done" {
		return ""
	}
	if previous.Status == "done" {
		return previous.CompletedAt
	}
	return at.UTC().Format(time.RFC3339Nano)
}
