package app

import (
	"errors"
	"strings"

	"github.com/s4na/kifu/internal/domain/review"
	"go.yaml.in/yaml/v3"
)

func (s *Services) Configure(mode string, data []byte) error {
	var cfg struct {
		Collaboration Collaboration              `yaml:"collaboration"`
		Users         []string                   `yaml:"users"`
		Platforms     map[string]review.Platform `yaml:"review_platforms"`
		Modes         map[string]struct {
			Query string `yaml:"default_query"`
		} `yaml:",inline"`
	}
	if err := yaml.Unmarshal(data, &cfg); err != nil {
		return err
	}
	platforms, err := review.NewPlatforms(cfg.Platforms)
	if err != nil {
		return err
	}
	users := []string{}
	seen := map[string]bool{}
	if mode == "demo" {
		cfg.Users = append(cfg.Users, "アオ", "ミドリ", "スミレ", "コハク")
	}
	for _, name := range cfg.Users {
		name = strings.TrimSpace(name)
		if name == "" || strings.ContainsAny(name, "\n\r\x00") {
			return errors.New("users に空の名前や改行は使えません")
		}
		if !seen[name] {
			users = append(users, name)
			seen[name] = true
		}
	}
	if err := cfg.Collaboration.validate(); err != nil {
		return err
	}
	s.Collaboration = cfg.Collaboration
	s.Items.Users = users
	s.Config = Config{Collaboration: cfg.Collaboration.Enabled, Users: users, Mode: mode, Query: cfg.Modes[mode].Query, Platforms: platforms}
	s.Reviews.Platforms = platforms
	return nil
}
