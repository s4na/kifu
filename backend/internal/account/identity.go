package account

import "errors"

type Identity struct{ Provider, Issuer, Subject string }

// LinkIdentity is for a trusted adapter after it has verified the external identity
// and the owner of the account. Never link accounts by matching email addresses.
func (s Service) LinkIdentity(userID string, i Identity) error {
	if i.Provider == "password" {
		return errors.New("invalid provider")
	}
	result, err := s.DB.Exec(`INSERT INTO credentials(user_id,provider,issuer,subject) SELECT id,?,?,? FROM users WHERE id=?`, i.Provider, i.Issuer, i.Subject, userID)
	if err != nil {
		return err
	}
	if n, err := result.RowsAffected(); err != nil || n != 1 {
		return errors.New("unknown user")
	}
	return nil
}

func (s Service) ResolveIdentity(i Identity) (User, error) {
	var u User
	err := s.DB.QueryRow(`SELECT users.id,handle FROM users JOIN credentials ON users.id=user_id WHERE provider=? AND issuer=? AND subject=? AND provider<>'password'`, i.Provider, i.Issuer, i.Subject).Scan(&u.ID, &u.Handle)
	return u, err
}
