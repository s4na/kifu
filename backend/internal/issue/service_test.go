package issue

import (
	"testing"
	"time"
)

func TestCompletionTime(t *testing.T) {
	at := time.Date(2026, 1, 2, 9, 0, 0, 0, time.FixedZone("JST", 9*3600))
	for _, tc := range []struct {
		from       State
		next, want string
	}{
		{State{}, "done", "2026-01-02T00:00:00Z"},
		{State{Status: "todo"}, "done", "2026-01-02T00:00:00Z"},
		{State{Status: "done", CompletedAt: "previous"}, "done", "previous"},
		{State{Status: "done", CompletedAt: "previous"}, "waiting", ""},
		{State{Status: "in_progress"}, "todo", ""},
	} {
		if got := tc.from.CompletionTime(tc.next, at); got != tc.want {
			t.Errorf("%s -> %s: got %q, want %q", tc.from.Status, tc.next, got, tc.want)
		}
	}
}
