package archlint

import (
	"strings"
	"testing"
	"testing/fstest"
)

func checkSource(root fstest.MapFS, allow func(string) bool) ([]string, error) {
	return (Policy{Root: "internal", AllowSQL: allow}).Check(root)
}

func TestSource(t *testing.T) {
	for _, tc := range []struct {
		src  string
		want string
	}{
		{"//declscope:shared", "declscope"},
		{"//declscope:shared(test)", "declscope"},
		{"//declscope:shared(test) // integration fixtures read this value", ""},
		{"//declscope:shared // ...", "declscope"},
		{"//declscope:ignore", "declscope"},
		{"//declscope:ignore boundary,qualify", "declscope"},
		{"//declscope:ignore boundary // 共通の設定を読むため", ""},
		{"//declscope:shared // used by both adapters", ""},
		{"//declscope:namespace foo", ""},
		{`const x="//declscope:shared"`, ""},
		{`const x="SEL"+("ECT id FROM items")`, "SQL"},
		{"var x=`-- note\n/* block */ sElEcT\nid from items`", "SQL"},
		{`var x="WITH t AS (SELECT 1) SELECT * FROM t"`, "SQL"},
		{`var x="INSERT OR REPLACE INTO t VALUES (?)"`, "SQL"},
		{`var x="UPDATE items SET id=1"`, "SQL"},
		{`var x="DELETE FROM items"`, "SQL"},
		{`var x="CREATE UNIQUE INDEX idx ON t(id)"`, "SQL"},
		{`var x="PRAGMA data_version"`, "SQL"},
		{`var x="Select an item"`, ""},
		{"// SELECT * FROM items", ""},
		{"type T struct { X string `select id from t` }", ""},
	} {
		t.Run(tc.src, func(t *testing.T) {
			root := fstest.MapFS{"a.go": {Data: []byte("package a\n" + tc.src + "\n")}}
			got, err := checkSource(root, func(string) bool { return false })
			if err != nil {
				t.Fatal(err)
			}
			if tc.want == "" {
				if len(got) > 0 {
					t.Fatal(got)
				}
			} else if len(got) != 1 || !strings.Contains(got[0], tc.want) || !strings.HasPrefix(got[0], "a.go:2:") {
				t.Fatal(got)
			}
		})
	}
}

func TestAllowedSQLStillChecksReasons(t *testing.T) {
	root := fstest.MapFS{
		"store/a.go":  {Data: []byte("package a\n//declscope:shared\nconst x=\"SELECT 1\"")},
		"vendor/b.go": {Data: []byte("invalid")},
	}
	got, err := checkSource(root, func(name string) bool { return name == "store/a.go" })
	if err != nil || len(got) != 1 || !strings.Contains(got[0], "declscope") {
		t.Fatal(got, err)
	}
	root["broken.go"] = &fstest.MapFile{Data: []byte("invalid")}
	if _, err := checkSource(root, func(string) bool { return true }); err == nil {
		t.Fatal("ignored parse error")
	}
}
