package view

import (
	"strconv"
	"strings"
)

type Query struct {
	Archived                        string
	Statuses, Tags, DueDates, Words []string
	Assignees, MemberOf             []string
	Under                           []int64
	Invalid, WithoutProject         bool
}

// CleanQuery preserves the remaining terms of views and links saved before v2.
func CleanQuery(query string) string {
	if !strings.Contains(query, "priority:") {
		return query
	}
	terms := strings.Fields(query)
	kept := terms[:0]
	for _, term := range terms {
		if !strings.HasPrefix(term, "priority:") {
			kept = append(kept, term)
		}
	}
	return strings.Join(kept, " ")
}

// Parse retains repeated conditions. An item must satisfy all of them.
func Parse(query string) Query {
	q := Query{Archived: "false"}
	for word := range strings.FieldsSeq(CleanQuery(query)) {
		key, value, _ := strings.Cut(word, ":")
		if word == "project:none" {
			q.WithoutProject = true
			continue
		}
		switch key {
		case "status":
			q.Statuses = append(q.Statuses, value)
		case "assignee":
			q.Assignees = append(q.Assignees, value)
		case "memberof":
			q.MemberOf = append(q.MemberOf, value)
		case "due":
			q.DueDates = append(q.DueDates, value)
		case "tag":
			q.Tags = append(q.Tags, value)
		case "under":
			id, err := strconv.ParseInt(value, 10, 64)
			if err != nil || id <= 0 {
				q.Invalid = true
				continue
			}
			q.Under = append(q.Under, id)
		case "archived":
			q.Archived = value
		default:
			q.Words = append(q.Words, strings.ToLower(word))
		}
	}
	return q
}

// SQLite's built-in lower() only folds ASCII.
func (q Query) MatchesTitle(title string) bool {
	if len(q.Words) == 0 {
		return true
	}
	title = strings.ToLower(title)
	for _, word := range q.Words {
		if !strings.Contains(title, word) {
			return false
		}
	}
	return true
}
