package fractional

import (
	"math/rand/v2"
	"slices"
	"strings"
	"testing"
)

func check(t *testing.T, left, right string) string {
	t.Helper()
	k, err := Between(left, right)
	if err != nil || k <= left || (right != "" && k >= right) || strings.HasSuffix(k, "0") || strings.Trim(k, "0123456789") != "" {
		t.Fatalf("Between(%q, %q) = %q, %v", left, right, k, err)
	}
	return k
}

func TestBounds(t *testing.T) {
	for _, p := range [][2]string{{"", ""}, {"", "0001"}, {"999", ""}, {"19", "2"}, {"12", "120001"}, {"19", "199"}, {"00019", "0002"}} {
		check(t, p[0], p[1])
	}
	for _, p := range [][2]string{{"1", "1"}, {"3", "2"}, {"0", "1"}, {"", "10"}, {"-1", ""}, {"", "a"}, {"１", ""}} {
		if _, err := Between(p[0], p[1]); err == nil {
			t.Errorf("accepted %q", p)
		}
	}
}

func TestRepeatedInsertion(t *testing.T) {
	left, right := "1", "2"
	for range 3000 {
		right = check(t, left, right)
	}
	for range 3000 {
		left = check(t, left, right)
	}
}

func TestRandomInsertions(t *testing.T) {
	rng := rand.New(rand.NewPCG(11, 29))
	keys := []string{"", ""}
	for range 10000 {
		i := rng.IntN(len(keys)-1) + 1
		keys = slices.Insert(keys, i, check(t, keys[i-1], keys[i]))
	}
}
