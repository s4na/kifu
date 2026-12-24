package review_test

import (
	"errors"
	"slices"
	"testing"

	"github.com/s4na/kifu/internal/review"
)

func TestSelectDeliveryClaimsOnlyExplanationWhileWaiting(t *testing.T) {
	pending := map[string][]review.Message{"a": {{Intent: "execute"}}, "b": {{Intent: "explain"}}}
	read := func(key string) ([]review.Message, int, error) { return pending[key], 0, nil }
	keys := []string{"a", "b", "c"}
	d, claim, err := review.SelectDelivery(keys, read)
	if err != nil || d.Intent != "explain" || !slices.Equal(claim, []string{"b"}) {
		t.Fatal(d, claim, err)
	}
	delete(pending, "b")
	if _, claim, err = review.SelectDelivery(keys, read); !errors.Is(err, review.ErrPending) || len(claim) != 0 {
		t.Fatal(claim, err)
	}
}
