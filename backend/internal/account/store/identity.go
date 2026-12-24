package store

import (
	"errors"

	"github.com/s4na/kifu/internal/account"
)

func (s Repository) LinkIdentity(userID string, i account.Identity) error {
	result, err := s.DB.Exec(`INSERT INTO credentials(user_id,provider,issuer,subject) SELECT id,?,?,? FROM users WHERE id=?`, i.Provider, i.Issuer, i.Subject, userID)
	if err != nil {
		return err
	}
	if n, err := result.RowsAffected(); err != nil || n != 1 {
		return errors.New("unknown user")
	}
	return nil
}

func (s Repository) ResolveIdentity(i account.Identity) (account.User, error) {
	var u account.User
	err := s.DB.QueryRow(`SELECT users.id,handle FROM users JOIN credentials ON users.id=user_id WHERE provider=? AND issuer=? AND subject=? AND provider<>'password'`, i.Provider, i.Issuer, i.Subject).Scan(&u.ID, &u.Handle)
	return u, err
}
