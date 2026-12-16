// Package account separates workspace users from the identities they sign in with.
package account

import (
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"errors"
	"regexp"
	"strings"
	"unicode/utf8"
)

type User struct {
	ID     string `json:"id"`
	Handle string `json:"handle"`
}
type Identity struct{ Provider, Issuer, Subject string }
type Password struct {
	Salt, Hash []byte
	Iterations int
}
type Repository interface {
	SetPassword(string, Password) (User, error)
	LookupPassword(string) (User, Password, error)
	LinkIdentity(string, Identity) error
	ResolveIdentity(Identity) (User, error)
}

type Service struct{ Repo Repository }

var validHandle = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,48}$`)

func (s Service) SetPassword(handle, secret string) (User, error) {
	if !validHandle.MatchString(handle) || !utf8.ValidString(secret) || utf8.RuneCountInString(secret) < 15 || len(secret) > 1024 || strings.ContainsAny(secret, "\r\n\x00") {
		return User{}, errors.New("ID は英数字・下線・ハイフンで48文字以内、パスワードは15文字以上1024バイト以内で指定してください")
	}
	p := Password{Salt: make([]byte, 16), Iterations: 600000}
	rand.Read(p.Salt)
	hash, err := pbkdf2.Key(sha256.New, secret, p.Salt, p.Iterations, 32)
	if err != nil {
		return User{}, err
	}
	p.Hash = hash
	return s.Repo.SetPassword(handle, p)
}

func (p Password) Matches(secret string) bool {
	if p.Iterations < 600000 || p.Iterations > 2000000 || len(secret) > 1024 {
		return false
	}
	hash, err := pbkdf2.Key(sha256.New, secret, p.Salt, p.Iterations, 32)
	return err == nil && subtle.ConstantTimeCompare(hash, p.Hash) == 1
}
