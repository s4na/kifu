package app

import (
	"slices"
	"testing"
)

func TestYAMLConfiguration(t *testing.T) {
	const config = `
users: ["001", "ＸＸＸ　ＸＸ", "ＸＸＸ　ＸＸ"]
team:
  default_query: "status:todo #確認"
other:
  default_query: status:done
auth:
  password: true
`
	var s Services
	if err := s.Configure("team", []byte(config)); err != nil {
		t.Fatal(err)
	}
	if !s.Auth.Password || s.Config.Query != "status:todo #確認" || !slices.Equal(s.Config.Users, []string{"001", "ＸＸＸ　ＸＸ"}) {
		t.Fatal("lost mode, quoted text, or user IDs", s.Config)
	}
	for _, invalid := range []string{
		"auth: {password: true, password: false}",
		"auth: {password: [true]}",
		"users: [",
	} {
		if err := s.Configure("team", []byte(invalid)); err == nil {
			t.Errorf("accepted %q", invalid)
		}
	}
	if err := s.Configure("personal", []byte(config)); err != nil || s.Auth.Password || s.Config.Query != "" || !slices.Equal(s.Config.Users, []string{"自分"}) {
		t.Fatal("team settings leaked into personal mode", err)
	}
}
