package archlint

import (
	"strings"
	"testing"
	"testing/fstest"
)

func TestProductionPolicy(t *testing.T) {
	p := Policy{Module: "example.org/m", Root: "internal", Packages: map[string][]string{
		"a": {"b"}, "b": {}, "app": nil,
	}, SQLExceptions: []string{"internal/app/seed.go"}}
	root := fstest.MapFS{
		"internal/a/a.go":      {Data: []byte("package a\nimport _ \"example.org/m/internal/b\"")},
		"internal/b/b.go":      {Data: []byte("package b")},
		"internal/app/seed.go": {Data: []byte("package app\nconst q=\"SELECT 1\"")},
		"internal/a/a_test.go": {Data: []byte("package a\nimport _ \"example.org/m/internal/b\"")},
	}
	if got, err := p.Check(root); err != nil || len(got) > 0 {
		t.Fatal(got, err)
	}
	root["internal/a/a.go"].Data = []byte("package a\nimport _ \"example.org/m/internal/b/store\"")
	root["internal/new/sub/x.go"] = &fstest.MapFile{Data: []byte("package sub")}
	root["internal/app/seed.go"].Data = []byte("package app\n// SELECT 1")
	got, err := p.Check(root)
	if err != nil || len(got) != 4 {
		t.Fatal(got, err)
	}
	for _, want := range []string{"unclassified package: new/sub", "unexpected dependency: a -> b/store", "unused dependency: a -> b", "unused SQL exception: internal/app/seed.go"} {
		if !strings.Contains(strings.Join(got, "\n"), want) {
			t.Errorf("missing %q in %v", want, got)
		}
	}
}
