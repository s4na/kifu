package item

import (
	"errors"
	"net/url"
	"strings"

	"github.com/s4na/kifu/internal/concurrency"
	"github.com/s4na/kifu/internal/initiative"
	"github.com/s4na/kifu/internal/issue"
	"github.com/s4na/kifu/internal/project"
	"github.com/s4na/kifu/internal/recurrence"
	"github.com/s4na/kifu/internal/view"
)

var ErrConflict = concurrency.ErrConflict
var ErrInvalid = errors.New("種類、タイトル、親、ステータス、日付、表示モードを確認してください")

func Normalize(i Item) (Item, error) {
	i.Title = strings.TrimSpace(i.Title)

	if i.Title == "" || i.ID < 0 || i.Parent < 0 {
		return Item{}, ErrInvalid
	}
	if i.PlannedStart != "" || i.PlannedEnd != "" {
		if i.Kind == "view" || i.PlannedStart == "" || i.PlannedEnd < i.PlannedStart || !issue.ValidDue(i.PlannedStart) || !issue.ValidDue(i.PlannedEnd) {
			return Item{}, errors.New("作業予定期間の開始日と終了日を確認してください")
		}
	}
	switch i.Kind {
	case "initiative":
		if !initiative.ValidParent(i.Parent) {
			return Item{}, ErrInvalid
		}
	case "project":
	case "issue":
		if i.Status == "" {
			i.Status = "backlog"
		}
		if i.Recurrence != "" {
			if i.Due == "" {
				return Item{}, errors.New("繰り返すイシューには期限を指定してください")
			}
			if _, err := recurrence.ParseRule(i.Recurrence); err != nil {
				return Item{}, err
			}
		}
		if !issue.ValidStatus(i.Status) {
			return Item{}, ErrInvalid
		}
		if !issue.ValidDue(i.Due) || !issue.ValidDue(i.ReleaseDate) || !issue.ValidDue(i.ResumeDate) {
			return Item{}, ErrInvalid
		}
	case "view":
		i.Query = view.CleanQuery(i.Query)
		if !view.ValidMode(i.Mode) || i.Parent != 0 {
			return Item{}, ErrInvalid
		}
	default:
		return Item{}, ErrInvalid
	}
	if i.Kind != "view" && (i.Mode != "" || i.Query != "") {
		return Item{}, ErrInvalid
	}
	if i.Kind != "issue" && i.Status != "" && (i.Kind == "view" || !issue.ValidStatus(i.Status)) {
		return Item{}, ErrInvalid
	}
	if i.Kind != "issue" && (i.Recurrence != "" || i.Due != "" ||
		i.ResumeDate != "" || i.ReleaseDate != "" || len(i.RelatedURLs) > 0 || len(i.Assignments) > 0 ||
		len(i.Tags) > 0 || len(i.Todos) > 0 || i.Body != "") {
		return Item{}, ErrInvalid
	}

	if i.Kind == "issue" {
		for n, raw := range i.RelatedURLs {
			raw = strings.TrimSpace(raw)
			u, err := url.Parse(raw)
			if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Hostname() == "" || u.User != nil || strings.ContainsAny(raw, " \\\t\r\n") {
				return Item{}, errors.New("関連URLにはユーザー名やパスワードを含まない HTTP または HTTPS のURLを指定してください")
			}
			i.RelatedURLs[n] = raw
		}
		tags, err := issue.NormalizeDetails(i.Tags, i.Todos)
		if err != nil {
			return Item{}, err
		}
		i.Tags = tags
	}
	return i, nil
}

//declscope:shared // Save and hierarchy checks enforce the same parent constraints.
func allowsParent(child, parent string) bool {
	switch child {
	case "project":
		return project.AllowsParent(parent)
	case "issue":
		return issue.AllowsParent(parent)
	}
	return false
}
