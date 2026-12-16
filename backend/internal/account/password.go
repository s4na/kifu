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

type Password struct {
	Salt, Hash []byte
	Iterations int
}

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

	tx, err := s.DB.Begin()
	if err != nil {
		return User{}, err
	}
	defer tx.Rollback()
	user := User{Handle: handle}
	err = tx.QueryRow(`INSERT INTO users(id,handle) VALUES(?,?) ON CONFLICT(handle) DO UPDATE SET handle=excluded.handle RETURNING id`, rand.Text(), handle).Scan(&user.ID)
	if err != nil {
		return User{}, err
	}
	result, err := tx.Exec(`INSERT INTO credentials(user_id,provider,issuer,subject,password_hash,salt,iterations)
 VALUES(?,'password','',?,?,?,?) ON CONFLICT(provider,issuer,subject) DO UPDATE SET password_hash=excluded.password_hash,salt=excluded.salt,iterations=excluded.iterations
 WHERE credentials.user_id=excluded.user_id`, user.ID, handle, p.Hash, p.Salt, p.Iterations)
	if err != nil {
		return User{}, err
	}
	if n, err := result.RowsAffected(); err != nil || n != 1 {
		return User{}, errors.New("ID は登録済みです")
	}
	return user, tx.Commit()
}

func (s Service) LookupPassword(handle string) (User, Password, error) {
	var u User
	var p Password
	err := s.DB.QueryRow(`SELECT users.id,handle,password_hash,salt,iterations FROM users JOIN credentials ON user_id=users.id WHERE provider='password' AND issuer='' AND subject=?`, handle).Scan(&u.ID, &u.Handle, &p.Hash, &p.Salt, &p.Iterations)
	return u, p, err
}

func (p Password) Matches(secret string) bool {
	if p.Iterations < 600000 || p.Iterations > 2000000 || len(secret) > 1024 {
		return false
	}
	hash, err := pbkdf2.Key(sha256.New, secret, p.Salt, p.Iterations, 32)
	return err == nil && subtle.ConstantTimeCompare(hash, p.Hash) == 1
}
