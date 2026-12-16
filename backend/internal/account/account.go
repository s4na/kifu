// Package account separates workspace users from the identities they sign in with.
package account

import "github.com/s4na/kifu/internal/persistence/sqlite"

type Service struct{ DB sqlite.DB }

type User struct {
	ID     string `json:"id"`
	Handle string `json:"handle"`
}
