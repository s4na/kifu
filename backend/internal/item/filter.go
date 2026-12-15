package item

import (
	"slices"
	"strconv"
	"strings"
)

func Matches(i Item, parents map[int64]int64, q string) bool {
	archived := "false"
	for _, term := range strings.Fields(q) {
		key, v, _ := strings.Cut(term, ":")
		switch key {
		case "archived":
			archived = v
		case "status":
			if i.Status != v {
				return false
			}
		case "tag":
			if !slices.Contains(i.Tags, v) {
				return false
			}
		case "due":
			if i.Due != v {
				return false
			}
		case "under":
			id, err := strconv.ParseInt(v, 10, 64)
			if err != nil || id <= 0 {
				return false
			}
			p := i.Parent
			for p != 0 && p != id {
				p = parents[p]
			}
			if p == 0 {
				return false
			}
		default:
			if !strings.Contains(strings.ToLower(i.Title), strings.ToLower(term)) {
				return false
			}
		}
	}
	return archived == "all" || archived == strconv.FormatBool(i.Archived != "")
}
