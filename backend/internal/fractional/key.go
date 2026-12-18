// Package fractional generates variable-length ordering keys. Compare them
// bytewise, without parsing numbers or using a locale-sensitive collation.
package fractional

import (
	"errors"
	"strings"
)

// Between returns a key strictly inside (left, right). An empty bound means
// the start or end of the list. Keys are decimal digits without trailing
// zeros, so ordinary string order agrees with exact fractional order.
func Between(left, right string) (string, error) {
	if !valid(left) || !valid(right) || (right != "" && left >= right) {
		return "", errors.New("invalid fractional key bounds")
	}
	var key strings.Builder
	for i := 0; ; i++ {
		lo, hi := byte('0'), byte('9'+1)
		if i < len(left) {
			lo = left[i]
		}
		if i < len(right) {
			hi = right[i]
		}
		if hi-lo > 1 {
			key.WriteByte(lo + (hi-lo)/2)
			return key.String(), nil
		}
		key.WriteByte(lo)
		// Adjacent digits: any extension of the lower prefix is below right.
		if lo < hi {
			right = ""
		}
	}
}

func valid(key string) bool {
	for i := 0; i < len(key); i++ {
		if key[i] < '0' || key[i] > '9' {
			return false
		}
	}
	return !strings.HasSuffix(key, "0")
}
