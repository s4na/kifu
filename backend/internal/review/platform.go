package review

import (
	"fmt"
	"maps"
	"net/url"
	"regexp"
	"slices"
	"strings"
)

type Platform struct {
	ID          string `yaml:"-" json:"id"`
	Name        string `yaml:"name" json:"name"`
	BaseURL     string `yaml:"base_url" json:"base_url"`
	PathPattern string `yaml:"path_pattern" json:"path_pattern,omitempty"`
	Hint        string `yaml:"hint" json:"hint,omitempty"`
	//declscope:shared // Platform configuration and matching share a compiled expression.
	pattern *regexp.Regexp
}

type Platforms []Platform

var platformID = regexp.MustCompile(`^[a-z][a-z0-9_-]*$`)
var pathChars = regexp.MustCompile(`^[a-zA-Z0-9._~/-]+$`)

//declscope:shared // Review source validation follows platform path rules.
func validPath(path string) bool {
	if !pathChars.MatchString(path) {
		return false
	}
	for part := range strings.SplitSeq(path, "/") {
		if part == "" || part == "." || part == ".." {
			return false
		}
	}
	return true
}

func NewPlatforms(extra map[string]Platform) (Platforms, error) {
	result := Platforms{
		{ID: "github", Name: "GitHub", BaseURL: "https://github.com/", Hint: "owner/repo または PR・Issue の URL"},
		{ID: "notion", Name: "Notion", BaseURL: "https://www.notion.so/", Hint: "ページ ID または URL"},
	}
	seen := map[string]bool{"https://github.com/": true, "https://notion.so/": true, "https://www.notion.so/": true}
	for _, id := range slices.Sorted(maps.Keys(extra)) {
		p := extra[id]
		if !platformID.MatchString(id) || id == "github" || id == "notion" {
			return nil, fmt.Errorf("review_platforms: invalid or reserved ID %q", id)
		}
		p.ID = id
		if p.Name == "" {
			p.Name = id
		}
		u, err := url.Parse(p.BaseURL)
		if err != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil || strings.ContainsAny(p.BaseURL, "?#%") {
			return nil, fmt.Errorf("review_platforms.%s.base_url: expected an HTTPS URL without credentials, query or fragment", id)
		}
		prefix := strings.TrimSuffix(u.Path, "/")
		if prefix != "" && !validPath(strings.TrimPrefix(prefix, "/")) {
			return nil, fmt.Errorf("review_platforms.%s.base_url: invalid path", id)
		}
		p.BaseURL = "https://" + strings.ToLower(u.Host) + prefix + "/"
		if seen[p.BaseURL] {
			return nil, fmt.Errorf("review_platforms.%s.base_url: duplicate URL", id)
		}
		seen[p.BaseURL] = true
		if p.PathPattern != "" {
			p.pattern, err = regexp.Compile(`\A(?:` + p.PathPattern + `)\z`)
			if err != nil {
				return nil, fmt.Errorf("review_platforms.%s.path_pattern: %w", id, err)
			}
		}
		result = append(result, p)
	}
	return result, nil
}

// When several services share a host, prefer the most specific base path.
//
//declscope:shared // Review sources use the platform URL resolver.
func (ps Platforms) resolve(u *url.URL) (string, string) {
	host := strings.ToLower(u.Host)
	if host == "notion.so" {
		host = "www.notion.so"
	}
	raw := "https://" + host + u.Path
	var id, base string
	for _, p := range ps {
		if len(p.BaseURL) > len(base) && strings.HasPrefix(raw, p.BaseURL) {
			id, base = p.ID, p.BaseURL
		}
	}
	return id, strings.TrimSuffix(strings.TrimPrefix(raw, base), "/")
}
