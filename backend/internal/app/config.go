package app

import (
	"github.com/s4na/kifu/internal/domain/review"
	"go.yaml.in/yaml/v3"
)

func (s *Services) Configure(mode string, data []byte) error {
	var cfg struct {
		Platforms map[string]review.Platform `yaml:"review_platforms"`
		Modes     map[string]struct {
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
	s.Config = Config{Mode: mode, Query: cfg.Modes[mode].Query, Platforms: platforms}
	s.Reviews.Platforms = platforms
	return nil
}
