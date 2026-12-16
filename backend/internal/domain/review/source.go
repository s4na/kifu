package review

import (
	"errors"
	"net/url"
	"regexp"
	"strings"
)

var githubPath = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9-]*/[a-zA-Z0-9_.-]+(/(pull|issues)/[1-9][0-9]*)?$`)
var notionID = regexp.MustCompile(`(?i)(?:^|-)([a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$`)

// Keep only a stable path. Shared links can include private query parameters.
func (r *NewReview) normalizeSource() error {
	r.Platform = strings.ToLower(strings.TrimSpace(r.Platform))
	r.Path = strings.TrimSpace(r.Path)
	if r.Platform == "" && r.Path == "" {
		return nil
	}
	if u, err := url.Parse(r.Path); err == nil && u.IsAbs() {
		var platform string
		switch strings.ToLower(u.Host) {
		case "github.com":
			platform = "github"
		case "notion.so", "www.notion.so":
			platform = "notion"
		}
		if u.Scheme != "https" || u.User != nil || platform == "" || (r.Platform != "" && r.Platform != platform) {
			return errors.New("参照先のプラットフォームと URL を確認してください")
		}
		r.Platform = platform
		r.Path = strings.Trim(u.Path, "/")
		if platform == "notion" {
			last := r.Path[strings.LastIndex(r.Path, "/")+1:]
			if match := notionID.FindStringSubmatch(last); match != nil {
				r.Path = match[1]
			}
		}
	}
	switch r.Platform {
	case "github":
		parts := strings.Split(r.Path, "/")
		if !githubPath.MatchString(r.Path) || parts[1] == "." || parts[1] == ".." {
			return errors.New("GitHub は owner/repo、owner/repo/pull/番号、owner/repo/issues/番号のいずれかで指定してください")
		}
	case "notion":
		if notionID.FindString(r.Path) != r.Path || r.Path == "" || strings.HasPrefix(r.Path, "-") {
			return errors.New("Notion のページ ID またはページ URL を指定してください")
		}
		r.Path = strings.ToLower(strings.ReplaceAll(r.Path, "-", ""))
	default:
		return errors.New("参照先は GitHub または Notion を選ぶか、URL を指定してください")
	}
	return nil
}
