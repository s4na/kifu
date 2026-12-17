package issue

import (
	"errors"
	"math"
	"slices"
	"strings"
)

type Assignment struct {
	User        string  `json:"user" jsonschema:"Stable directory ID or legacy name from get_config.users"`
	ActualHours float64 `json:"actual_hours" yaml:"actual_hours" jsonschema:"Nonnegative actual hours worked for this user"`
}

func ValidateAssignments(rows, previous []Assignment, users []string) error {
	seen := map[string]bool{}
	for _, r := range rows {
		if strings.TrimSpace(r.User) == "" || seen[r.User] {
			return errors.New("担当者は重複しないように選んでください")
		}
		seen[r.User] = true
		if math.IsNaN(r.ActualHours) || math.IsInf(r.ActualHours, 0) || r.ActualHours < 0 {
			return errors.New("実績工数は0以上の時間で入力してください")
		}
		// Keep historical assignments editable after a user leaves the roster.
		if users != nil && !slices.Contains(users, r.User) && !slices.ContainsFunc(previous, func(a Assignment) bool { return a.User == r.User }) {
			return errors.New("担当者は登録済みのメンバーから選んでください")
		}
	}
	return nil
}
