package item

import (
	"errors"
	"slices"
	"strings"
	"time"
)

var ErrInvalid = errors.New("種類、タイトル、親、ステータス、日付、表示モードを確認してください")

func ValidStatus(status string) bool {
	switch status {
	case "backlog", "todo", "in_progress", "waiting", "done":
		return true
	}
	return false
}

func Normalize(i Item) (Item, error) {
	i.Title = strings.TrimSpace(i.Title)

	if i.Title == "" || i.ID < 0 || i.Parent < 0 {
		return Item{}, ErrInvalid
	}
	switch i.Kind {
	case "initiative", "project":
	case "issue":
		if i.Status == "" {
			i.Status = "backlog"
		}
		if !ValidStatus(i.Status) {
			return Item{}, ErrInvalid
		}
		if _, err := time.Parse(time.DateOnly, i.Due); i.Due != "" && err != nil {
			return Item{}, ErrInvalid
		}
	case "view":
		switch i.Mode {
		case "list", "kanban", "schedule":
		default:
			return Item{}, ErrInvalid
		}
	default:
		return Item{}, ErrInvalid
	}
	if i.Kind != "issue" && (i.Status != "" || i.Due != "") || i.Kind != "view" && (i.Mode != "" || i.Query != "") {
		return Item{}, ErrInvalid
	}
	if (len(i.Tags) > 0 || len(i.Todos) > 0 || i.Body != "") && i.Kind != "issue" {
		return Item{}, ErrInvalid
	}
	for _, tag := range i.Tags {
		if tag == "" || strings.ContainsAny(tag, ",、，\x00") || strings.Join(strings.Fields(tag), "") != tag {
			return Item{}, errors.New("タグには空白やカンマを使えません")
		}
	}
	for n := range i.Todos {
		i.Todos[n].Title = strings.TrimSpace(i.Todos[n].Title)
		if i.Todos[n].Title == "" {
			return Item{}, errors.New("Todoのタイトルを入力してください")
		}
	}
	slices.Sort(i.Tags)
	i.Tags = slices.Compact(i.Tags)
	return i, nil
}

func AllowsParent(child, parent string) bool {
	return child == "project" && parent == "initiative" || child == "issue" && (parent == "issue" || parent == "project")
}
