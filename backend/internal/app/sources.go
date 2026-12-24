package app

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/s4na/kifu/internal/directory"
	"github.com/s4na/kifu/internal/directory/jsonfile"
	"github.com/s4na/kifu/internal/googleworkspace"
	"go.yaml.in/yaml/v3"
)

//declscope:shared // Directory setup consumes the source configuration.
type directoryConfig struct {
	directory.Settings `yaml:",inline"`
	Source             string                   `yaml:"source"`
	Google             *googleworkspace.Options `yaml:"google"`
	Access             map[string]string        `yaml:"access"`
}

// The local operator can initialize or repair a JSON roster without loading
// the previous file or starting network access.
func JSONDirectoryPath(mode string, data []byte, dir string) (string, error) {
	var cfg struct {
		Directory directoryConfig `yaml:"directory"`
	}
	if err := yaml.Unmarshal(data, &cfg); err != nil {
		return "", err
	}
	if mode == "personal" || cfg.Directory.Source != "json" {
		return "", errors.New("名簿の管理には directory.source: json を設定してください")
	}
	return filepath.Join(dir, "directory.json"), nil
}

//declscope:shared // Directory setup loads the configured member sources.
func (c directoryConfig) load(dir, transport string, authenticated bool) (directory.Settings, error) {
	if c.Source != "google" && (c.Google != nil || c.Access != nil) {
		return directory.Settings{}, errors.New("directory.google と directory.access は source: google の場合だけ指定できます")
	}
	if c.Source == "" {
		return c.Settings, nil
	}
	if c.Source != "json" && c.Source != "google" {
		return directory.Settings{}, errors.New("directory.source には json または google を指定してください")
	}
	if !authenticated || len(c.Logins) == 0 {
		return directory.Settings{}, errors.New("外部名簿を使うにはログインを有効にして directory.logins を指定してください")
	}
	if len(c.Files)+len(c.Users)+len(c.Groups)+len(c.Teams) != 0 {
		return directory.Settings{}, errors.New("directory.source と files、users、groups、teams は併用できません")
	}
	if dir == "" {
		return directory.Settings{}, errors.New("名簿の保存先がありません")
	}
	var err error
	if c.Source == "json" {
		c.Directory, err = jsonfile.ReadJSON(filepath.Join(dir, "directory.json"))
		if errors.Is(err, os.ErrNotExist) {
			return directory.Settings{}, errors.New("名簿がありません。kifu directory import で JSON を登録してください")
		}
		return c.Settings, err
	}
	if c.Google == nil {
		return directory.Settings{}, errors.New("directory.google に取得する範囲を指定してください")
	}
	for id, access := range c.Access {
		if !strings.HasPrefix(id, "google:") || (access != "read" && access != "write") {
			return directory.Settings{}, errors.New("directory.access には Google の名簿 ID と read または write を指定してください")
		}
	}
	c.Directory, err = googleDirectory(dir, transport, *c.Google, googleworkspace.Load)
	if err != nil {
		return directory.Settings{}, err
	}
	for i, u := range c.Users {
		c.Users[i].Access = cmp.Or(c.Access[u.ID], "read")
	}
	return c.Settings, nil
}

type googleSnapshot struct {
	Options googleworkspace.Options
	Roster  directory.Directory
}

type googleLoader func(context.Context, googleworkspace.Options, string) (directory.Directory, error)

// Only Web has network access. An unsuccessful refresh must not start a
// server with formerly authorized users. Offline commands reuse its last
// complete snapshot, and only for the same selection.
func googleDirectory(dir, transport string, opts googleworkspace.Options, load googleLoader) (directory.Directory, error) {
	if err := opts.Validate(); err != nil {
		return directory.Directory{}, err
	}
	path := filepath.Join(dir, "google-cache.json")
	if transport == "cli" || transport == "mcp" {
		var cached googleSnapshot
		b, err := readLimited(path, jsonfile.MaxJSONSize)
		if err != nil || json.Unmarshal(b, &cached) != nil || len(cached.Roster.Users) == 0 ||
			cached.Options.All != opts.All || !slices.Equal(cached.Options.Teams, opts.Teams) || !slices.Equal(cached.Options.Groups, opts.Groups) {
			return directory.Directory{}, errors.New("Google の取得対象に合う名簿がありません。先に Web サーバーを起動してください")
		}
		return cached.Roster, nil
	}
	token, err := readLimited(filepath.Join(dir, "google-access-token"), 16<<10)
	if err != nil {
		return directory.Directory{}, errors.New("このモードの保存先に google-access-token を用意してください")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()
	d, err := load(ctx, opts, strings.TrimSpace(string(token)))
	if err != nil {
		return directory.Directory{}, err
	}
	if err := jsonfile.WriteFile(path, googleSnapshot{Options: opts, Roster: d}); err != nil {
		return directory.Directory{}, err
	}
	return d, nil
}

func readLimited(path string, limit int64) ([]byte, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	b, err := io.ReadAll(io.LimitReader(f, limit+1))
	if int64(len(b)) > limit {
		return nil, errors.New("ファイルのサイズが上限を超えています")
	}
	return b, err
}
