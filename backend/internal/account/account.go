// Package account separates workspace users from the identities they sign in with.
package account

type User struct {
	ID     string `json:"id"`
	Handle string `json:"handle"`
}
