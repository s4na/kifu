//declscope:namespace wait

package review

import (
	"errors"
	"slices"
	"testing"
)

func TestSelectDeliveryClaimsOnlyExplanationWhileWaiting(t *testing.T) {
	pending := map[string][]Message{"a": {{Intent: "execute"}}, "b": {{Intent: "explain"}}}
	read := func(key string) ([]Message, int, error) { return pending[key], 0, nil }
	keys := []string{"a", "b", "c"}
	d, claim, err := SelectDelivery(keys, read)
	if err != nil || d.Intent != "explain" || !slices.Equal(claim, []string{"b"}) {
		t.Fatal(d, claim, err)
	}
	delete(pending, "b")
	if _, claim, err = SelectDelivery(keys, read); !errors.Is(err, errPending) || len(claim) != 0 {
		t.Fatal(claim, err)
	}
}
