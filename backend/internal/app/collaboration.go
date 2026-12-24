package app

import (
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"regexp"
	"strings"
)

type Auth struct {
	Password bool   `yaml:"password"`
	Host     string `yaml:"host"`
}

type CloudflareTURN struct {
	Enabled  bool   `yaml:"enabled"`
	KeyID    string `yaml:"key_id" json:"-"`
	APIToken string `yaml:"api_token" json:"-"`
}

// Credentials live only in Services. Config is also embedded in public HTML.
type Collaboration struct {
	Enabled   bool              `yaml:"enabled"`
	Host      string            `yaml:"host"`
	Members   map[string]string `yaml:"members"`
	Transport string            `yaml:"transport"`
	TURN      CloudflareTURN    `yaml:"cloudflare_turn"`
	STUN      string            `yaml:"stun"`
}

//declscope:shared // Application setup checks collaboration settings before use.
func (a Auth) validate(c Collaboration) error {
	password := a.Password
	if !c.Enabled && !password {
		return nil
	}
	if !password && len(c.Members) < 2 {
		return errors.New("collaboration.members に2人以上の認証情報が必要です")
	}
	if a.Host != "" && (!regexp.MustCompile(`^[a-z0-9][a-z0-9.-]*[a-z0-9]$`).MatchString(a.Host) || !strings.Contains(a.Host, ".")) {
		return errors.New("host には HTTPS のホスト名を指定してください")
	}
	if c.Enabled && c.TURN.Enabled {
		if !regexp.MustCompile(`^[a-zA-Z0-9_-]+$`).MatchString(c.TURN.KeyID) || strings.TrimSpace(c.TURN.APIToken) == "" {
			return errors.New("Cloudflare TURN には key_id と api_token が必要です")
		}
	}
	if c.STUN != "" && !regexp.MustCompile(`^stun:[a-zA-Z0-9.-]+(:[0-9]{1,5})?$`).MatchString(c.STUN) {
		return errors.New("collaboration.stun が不正です")
	}
	names := regexp.MustCompile(`^[a-zA-Z0-9_-]{1,48}$`)
	seen := map[string]bool{}
	for name, h := range c.Members {
		hash, err := hex.DecodeString(h)
		if !names.MatchString(name) || err != nil || len(hash) != sha256.Size || seen[string(hash)] {
			return errors.New("collaboration.members には英数字・ハイフン・下線の ID と個別のトークンの SHA-256 を指定してください")
		}
		seen[string(hash)] = true
	}
	return nil
}

func (c Collaboration) Authenticate(name, token string) bool {
	if !c.Enabled || len(token) < 32 || len(token) > 256 {
		return false
	}
	expected, _ := hex.DecodeString(c.Members[name])
	actual := sha256.Sum256([]byte(token))
	return subtle.ConstantTimeCompare(expected, actual[:]) == 1
}
