package review

import (
	"errors"
	"strings"
	"time"
)

type Search struct {
	ReviewFilter
	Platform, Path, Answered string
	Terms                    []string
}

//declscope:shared // Review queries share the search syntax.
func parseSearch(f ReviewFilter) (Search, error) {
	q := Search{ReviewFilter: f}
	for _, term := range strings.Fields(f.Query) {
		key, value, ok := strings.Cut(term, ":")
		if !ok {
			q.Terms = append(q.Terms, term)
			continue
		}
		switch key {
		case "platform":
			q.Platform = strings.ToLower(value)
		case "path":
			q.Path = value
		case "state":
			q.State = value
		case "answered":
			if _, err := time.Parse("2006-01", value); err != nil {
				return q, errors.New("回答月は answered:2026-12 の形式で指定してください")
			}
			q.Answered = value
		default:
			q.Terms = append(q.Terms, term)
			continue
		}
		if value == "" {
			return q, errors.New("検索条件の値を入力してください")
		}
	}
	if q.State == "" {
		q.State = "pending"
		if strings.TrimSpace(f.Query) != "" {
			q.State = "all"
		}
	}
	if q.State != "all" && q.State != "pending" && q.State != "answered" {
		return q, errors.New("state は pending、answered、all のいずれかを指定してください")
	}
	return q, nil
}
