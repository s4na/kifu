package store

import (
	"crypto/rand"
	"errors"

	"github.com/s4na/kifu/internal/account"
)

func (s Repository) SavePassword(handle string, p account.Password) (account.User, error) {
	tx, err := s.DB.Begin()
	if err != nil {
		return account.User{}, err
	}
	defer tx.Rollback()
	user := account.User{Handle: handle}
	err = tx.QueryRow(`INSERT INTO users(id,handle) VALUES(?,?) ON CONFLICT(handle) DO UPDATE SET handle=excluded.handle RETURNING id`, rand.Text(), handle).Scan(&user.ID)
	if err != nil {
		return account.User{}, err
	}
	result, err := tx.Exec(`INSERT INTO credentials(user_id,provider,issuer,subject,password_hash,salt,iterations)
 VALUES(?,'password','',?,?,?,?) ON CONFLICT(provider,issuer,subject) DO UPDATE SET password_hash=excluded.password_hash,salt=excluded.salt,iterations=excluded.iterations
 WHERE credentials.user_id=excluded.user_id`, user.ID, handle, p.Hash, p.Salt, p.Iterations)
	if err != nil {
		return account.User{}, err
	}
	if n, err := result.RowsAffected(); err != nil || n != 1 {
		return account.User{}, errors.New("ID は登録済みです")
	}
	return user, tx.Commit()
}

func (s Repository) LookupPassword(handle string) (account.User, account.Password, error) {
	var u account.User
	var p account.Password
	err := s.DB.QueryRow(`SELECT users.id,handle,password_hash,salt,iterations FROM users JOIN credentials ON user_id=users.id WHERE provider='password' AND issuer='' AND subject=?`, handle).Scan(&u.ID, &u.Handle, &p.Hash, &p.Salt, &p.Iterations)
	return u, p, err
}
