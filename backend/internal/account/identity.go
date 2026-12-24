package account

import "errors"

type Identity struct{ Provider, Issuer, Subject string }

// LinkIdentity is for a trusted adapter after it has verified the external identity
// and the owner of the account. Never link accounts by matching email addresses.
func (s Service) LinkIdentity(userID string, i Identity) error {
	if i.Provider == "password" {
		return errors.New("invalid provider")
	}
	return s.store.LinkIdentity(userID, i)
}
