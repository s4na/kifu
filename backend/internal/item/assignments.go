package item

import (
	"slices"

	"github.com/s4na/kifu/internal/directory"
	"github.com/s4na/kifu/internal/issue"
)

func NewAssignees(current, old []issue.Assignment, roster directory.Directory) []string {
	var recipients []string
	for _, row := range current {
		if !slices.ContainsFunc(old, func(p issue.Assignment) bool { return p.User == row.User }) && roster.Has(row.User) {
			recipients = append(recipients, row.User)
		}
	}
	return recipients
}
