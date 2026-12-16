package review

import "testing"

func TestSource(t *testing.T) {
	const id = "0123456789abcdef0123456789abcdef"
	for _, tc := range []struct{ platform, path, wantPlatform, wantPath string }{
		{"", "", "", ""},
		{"GitHub", " example/books ", "github", "example/books"},
		{"", "https://github.com/example/books/pull/12?share=1#discussion", "github", "example/books/pull/12"},
		{"github", "example/books/issues/2", "github", "example/books/issues/2"},
		{"notion", "01234567-89AB-CDEF-0123-456789abcdef", "notion", id},
		{"", "https://www.notion.so/workspace/Project-" + id + "?pvs=4", "notion", id},
	} {
		r := NewReview{Platform: tc.platform, Path: tc.path}
		if err := r.normalizeSource(nil); err != nil || r.Platform != tc.wantPlatform || r.Path != tc.wantPath {
			t.Errorf("%+v: %+v %v", tc, r, err)
		}
	}
	for _, r := range []NewReview{
		{Platform: "github"}, {Path: "example/books"}, {Platform: "github", Path: "example/.."},
		{Platform: "github", Path: "example/books/pull/0"}, {Path: "https://github.com.example.org/example/books"},
		{Platform: "notion", Path: "https://github.com/example/books"}, {Platform: "notion", Path: "title"},
	} {
		if r.normalizeSource(nil) == nil {
			t.Errorf("accepted %+v", r)
		}
	}
}

func TestCustomPlatform(t *testing.T) {
	ps, err := NewPlatforms(map[string]Platform{
		"docs":    {BaseURL: "https://example.org"},
		"tracker": {BaseURL: "https://example.org/browse", PathPattern: "[A-Z]+-[1-9][0-9]*"},
	})
	if err != nil {
		t.Fatal(err)
	}
	for _, r := range []NewReview{{Path: "https://example.org/browse/ABC-1?foo#bar"}, {Platform: "tracker", Path: "ABC-1"}} {
		if err := r.normalizeSource(ps); err != nil || r.Platform != "tracker" || r.Path != "ABC-1" {
			t.Fatal(r, err)
		}
	}
	for _, r := range []NewReview{{Path: "https://example.org/browse/aABC-1"}, {Platform: "docs", Path: "../abc"}, {Path: "https://example.org.evil.test/abc"}, {Platform: "docs", Path: "https://example.org/browse/ABC-1"}} {
		if r.normalizeSource(ps) == nil {
			t.Fatal(r)
		}
	}
	for _, p := range []Platform{{BaseURL: "http://example.org"}, {BaseURL: "https://github.com"}, {BaseURL: "https://example.org", PathPattern: "["}, {BaseURL: "https://example.org/?key=1"}} {
		if _, err := NewPlatforms(map[string]Platform{"extra": p}); err == nil {
			t.Fatal(p)
		}
	}
}
