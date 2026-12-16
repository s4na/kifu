package sqlite

import (
	"crypto/rand"
	"errors"

	"github.com/s4na/kifu/internal/domain/account"
)

func (s DB) SetPassword(handle string, p account.Password) (account.User, error) {
	tx, err := s.db.Begin()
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

func (s DB) LookupPassword(handle string) (account.User, account.Password, error) {
	var u account.User
	var p account.Password
	err := s.db.QueryRow(`SELECT users.id,handle,password_hash,salt,iterations FROM users JOIN credentials ON user_id=users.id WHERE provider='password' AND issuer='' AND subject=?`, handle).Scan(&u.ID, &u.Handle, &p.Hash, &p.Salt, &p.Iterations)
	return u, p, err
}

// LinkIdentity is for a trusted adapter after it has verified the external identity
// and the owner of the account. Never link accounts by matching email addresses.
func (s DB) LinkIdentity(userID string, i account.Identity) error {
	if i.Provider == "password" {
		return errors.New("invalid provider")
	}
	result, err := s.db.Exec(`INSERT INTO credentials(user_id,provider,issuer,subject) SELECT id,?,?,? FROM users WHERE id=?`, i.Provider, i.Issuer, i.Subject, userID)
	if err != nil {
		return err
	}
	if n, err := result.RowsAffected(); err != nil || n != 1 {
		return errors.New("unknown user")
	}
	return nil
}

func (s DB) ResolveIdentity(i account.Identity) (account.User, error) {
	var u account.User
	err := s.db.QueryRow(`SELECT users.id,handle FROM users JOIN credentials ON users.id=user_id WHERE provider=? AND issuer=? AND subject=? AND provider<>'password'`, i.Provider, i.Issuer, i.Subject).Scan(&u.ID, &u.Handle)
	return u, err
}
