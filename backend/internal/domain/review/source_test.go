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
		if err := r.normalizeSource(); err != nil || r.Platform != tc.wantPlatform || r.Path != tc.wantPath {
			t.Errorf("%+v: %+v %v", tc, r, err)
		}
	}
	for _, r := range []NewReview{
		{Platform: "github"}, {Path: "example/books"}, {Platform: "github", Path: "example/.."},
		{Platform: "github", Path: "example/books/pull/0"}, {Path: "https://github.com.example.org/example/books"},
		{Platform: "notion", Path: "https://github.com/example/books"}, {Platform: "notion", Path: "title"},
	} {
		if r.normalizeSource() == nil {
			t.Errorf("accepted %+v", r)
		}
	}
}
