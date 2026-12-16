package recurrence

import (
	"slices"
	"testing"
)

func TestRecurringDeadlines(t *testing.T) {
	for _, tc := range []struct {
		due, rule string
		want      []string
	}{
		{"2027-01-01", "daily;interval=3", []string{"2027-01-04", "2027-01-07"}},
		{"2027-01-08", "weekdays", []string{"2027-01-11"}},
		{"2027-01-08", "business", []string{"2027-01-12"}},
		{"2027-04-30", "business;interval=2", []string{"2027-05-07"}},
		{"2026-05-01", "business", []string{"2026-05-07"}},
		{"2026-09-18", "business", []string{"2026-09-24"}},
		{"2027-01-04", "weekly;interval=2;days=135", []string{"2027-01-06", "2027-01-08", "2027-01-18"}},
		{"2027-01-04", "weekly;adjust=next", []string{"2027-01-12", "2027-01-18"}},
		{"2027-01-04", "weekly;adjust=skip", []string{"2027-01-18"}},
		{"2027-01-01", "monthly;day=31;interval=3", []string{"2027-04-30", "2027-07-31"}},
		{"2027-01-01", "monthly;last=1", []string{"2027-02-28", "2027-03-31"}},
		{"2027-01-01", "monthly;nth=2:2", []string{"2027-02-09"}},
		{"2027-01-01", "monthly;nth=L:5", []string{"2027-02-26"}},
		{"2027-01-01", "monthly;nth=5:1", []string{"2027-03-29"}},
		{"2027-04-01", "monthly;business=3", []string{"2027-05-10"}},
		{"2027-01-01", "monthly;business=-1", []string{"2027-02-26"}},
		{"2027-01-01", "monthly;business=-3", []string{"2027-02-24"}},
		{"2027-01-01", "monthly;last=1;adjust=next", []string{"2027-03-01", "2027-03-31"}},
		{"2027-04-01", "monthly;day=1;adjust=previous", []string{"2027-04-30", "2027-06-01"}},
		{"2024-02-29", "yearly", []string{"2025-02-28", "2026-02-28", "2027-02-28", "2028-02-29"}},
		{"2026-04-01", "yearly;month=5;day=3;adjust=next", []string{"2027-05-06"}},
		{"2026-01-01", "yearly;month=1;day=1;adjust=previous", []string{"2026-12-31", "2027-12-31"}},
		{"2027-01-08", "daily;adjust=next", []string{"2027-01-12", "2027-01-13"}},
		{"2027-01-08", "daily;adjust=previous", []string{"2027-01-12", "2027-01-13"}},
		{"2027-01-08", "daily;until=2027-01-10", []string{"2027-01-09", "2027-01-10"}},
	} {
		t.Run(tc.rule, func(t *testing.T) {
			r, err := ParseRule(tc.rule)
			if err != nil {
				t.Fatal(err)
			}
			count := len(tc.want)
			if r.Until != "" {
				count = 5
			}
			dates, err := r.Upcoming(Occurrence{Due: tc.due}, StandardCalendar(), count)
			if err != nil {
				t.Fatal(err)
			}
			var got []string
			for _, d := range dates {
				got = append(got, d.Due)
			}
			if !slices.Equal(got, tc.want) {
				t.Errorf("got %v want %v", got, tc.want)
			}
		})
	}
}

func TestRejectInvalidRules(t *testing.T) {
	for _, raw := range []string{"daily;interval=0", "daily;interval=366", "monthly;interval=2;interval=3", "monthly;day=0", "monthly;day=10;last=1", "business;adjust=next", "monthly;business=0", "monthly;nth=9:2", "weekly;days=17", "weekly;days=11", "yearly;month=2;day=30", "yearly;month=12", "daily;adjust=unknown", "daily;until=2027-02-29", "daily;calendar=1", "monthly;foo=1"} {
		if _, err := ParseRule(raw); err == nil {
			t.Errorf("accepted %q", raw)
		}
	}
}
