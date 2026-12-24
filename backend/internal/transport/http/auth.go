package http

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"net/http"
	"sync"
	"time"

	"github.com/s4na/kifu/internal/account"
	"github.com/s4na/kifu/internal/app"
	"golang.org/x/time/rate"
)

type userKey struct{}

//declscope:shared // Routes use the authentication middleware defined with login handling.
func withUser(r *http.Request, user account.User) *http.Request {
	return r.WithContext(context.WithValue(r.Context(), userKey{}, user))
}

//declscope:shared // HTTP handlers read the same authenticated request identity.
func currentUser(r *http.Request) (account.User, bool) {
	u, ok := r.Context().Value(userKey{}).(account.User)
	return u, ok && u.ID != ""
}

type authenticator func(*http.Request) (account.User, bool)

//declscope:shared // Server setup builds the authenticator used by middleware.
func newAuthenticator(s app.Services) authenticator {
	if s.Auth.Password {
		return passwordAuth(s.Accounts)
	}
	if !s.Collaboration.Enabled {
		return nil
	}
	// Compatibility for installations configured with per-member tokens.
	return func(r *http.Request) (account.User, bool) {
		name, token, ok := r.BasicAuth()
		return account.User{ID: "token:" + name, Handle: name}, ok && s.Collaboration.Authenticate(name, token)
	}
}

func passwordAuth(accounts account.Service) authenticator {
	// Bind the short-lived cache to the stored hash. Rotating a password
	// invalidates the cached proof on the next request, including on other servers.
	type proof struct {
		mac   []byte
		until time.Time
	}
	verified := map[string]proof{}
	key := make([]byte, 32)
	rand.Read(key)
	var mu sync.Mutex
	attempts := rate.NewLimiter(4, 12)
	return func(r *http.Request) (account.User, bool) {
		name, secret, ok := r.BasicAuth()
		if !ok || len(name) > 48 || len(secret) > 1024 {
			return account.User{}, false
		}
		user, password, err := accounts.LookupPassword(name)
		mac := hmac.New(sha256.New, key)
		mac.Write(password.Hash)
		mac.Write([]byte(secret))
		tag := mac.Sum(nil)
		mu.Lock()
		defer mu.Unlock()
		cached := verified[user.ID]
		if err == nil && time.Now().Before(cached.until) && hmac.Equal(tag, cached.mac) {
			return user, true
		}
		if !attempts.Allow() {
			return account.User{}, false
		}
		if err != nil {
			password = account.Password{Salt: key[:16], Iterations: 600000}
		}
		if !password.Matches(secret) || err != nil {
			return account.User{}, false
		}
		verified[user.ID] = proof{tag, time.Now().Add(5 * time.Minute)}
		return user, true
	}
}
