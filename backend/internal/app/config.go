package app

import (
	"errors"
	"strings"

	"github.com/s4na/kifu/internal/directory"
	"github.com/s4na/kifu/internal/review"
	"go.yaml.in/yaml/v3"
)

func (s *Services) Configure(mode string, data []byte) error {
	return s.ConfigureAt(mode, data, "", "web")
}

func (s *Services) ConfigureAt(mode string, data []byte, dataDir, transport string) error {
	if mode == "personal" {
		// A personal database must never pick up the shared server's credentials or roster.
		data = nil
	}
	var cfg struct {
		Directory     directoryConfig            `yaml:"directory"`
		Auth          Auth                       `yaml:"auth"`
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
	if cfg.Auth.Password && len(cfg.Collaboration.Members) > 0 {
		return errors.New("auth.password と collaboration.members は併用できません")
	}
	if cfg.Auth.Host != "" {
		if !cfg.Auth.Password || cfg.Collaboration.Host != "" {
			return errors.New("auth.host は auth.password を有効にして単独で指定してください")
		}
	} else if cfg.Collaboration.Enabled {
		cfg.Auth.Host = cfg.Collaboration.Host
	}
	c := &cfg.Collaboration
	switch c.Transport {
	case "":
		c.Transport = "p2p"
		if c.TURN.Enabled {
			c.Transport = "turn"
		}
	case "turn":
		c.TURN.Enabled = true
	case "p2p", "websocket":
		if c.TURN.Enabled {
			return errors.New("cloudflare_turn.enabled: true は transport: turn と併用してください")
		}
	default:
		return errors.New("collaboration.transport は p2p、turn、websocket のいずれかを指定してください")
	}
	if err := cfg.Auth.validate(cfg.Collaboration); err != nil {
		return err
	}
	s.Auth = cfg.Auth
	s.Collaboration = cfg.Collaboration
	workspace := "personal"
	if s.Auth.Password || s.Collaboration.Enabled || len(cfg.Directory.Users)+len(cfg.Directory.Files) > 0 || cfg.Directory.Source != "" {
		workspace = "team"
	}
	if workspace == "personal" && len(users) == 0 {
		users = []string{"自分"}
	}
	s.Config = Config{BrowserDictation: s.Auth.Host != "", Workspace: workspace, DirectorySource: cfg.Directory.Source, Collaboration: cfg.Collaboration.Enabled, Users: users, Mode: mode, Query: cfg.Modes[mode].Query, Platforms: platforms}
	if s.db.DB == nil {
		return nil
	}
	s.bind("", directory.Directory{})
	settings, err := cfg.Directory.load(dataDir, transport, s.Auth.Password || s.Collaboration.Enabled)
	if err != nil {
		return err
	}
	return s.configureDirectory(settings)
}
