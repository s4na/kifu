package cli

import (
	"path/filepath"
	"strings"
	"testing"

	"github.com/s4na/kifu/internal/app"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

func TestTree(t *testing.T) {
	db, err := sqlite.Open(filepath.Join(t.TempDir(), "tree.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	s := app.New(db.WithSource("cli"))
	run := func(args ...string) any {
		t.Helper()
		got, err := Run(s, args)
		if err != nil {
			t.Fatalf("%v: %v", args, err)
		}
		return got
	}
	check := func(command, want string) {
		t.Helper()
		if got := run(strings.Fields(command)...); got != Text(want) {
			t.Fatalf("%s: got\n%s\nwant\n%s", command, got, want)
		}
	}
	check("tree", "")
	run("initiative", "create", "--title", "読書")
	run("project", "create", "--title", "本棚", "--parent", "1")
	run("issue", "create", "--parent", "2", "--title", "検索", "--status", "in_progress", "--todos", `[{"title":"設計","done":true},{"title":"実装"}]`)
	run("issue", "create", "--parent", "3", "--title", "検索欄", "--status", "waiting", "--todos", `[{"title":"確認"}]`)
	run("issue", "create", "--parent", "2", "--title", "公開", "--status", "todo")
	run("issue", "create", "--title", "メモ", "--status", "done")
	run("view", "create", "--title", "対象外", "--display", "list")
	const whole = `目標 #1 読書
└── プロジェクト #2 本棚
    ├── イシュー #3 検索 [作業中]
    │   ├── [x] 設計
    │   ├── [ ] 実装
    │   └── イシュー #4 検索欄 [待ち]
    │       └── [ ] 確認
    └── イシュー #5 公開 [やる]
`
	const single = "イシュー #6 メモ [完了]\n"
	check("tree", whole+single)
	check("initiative tree 1", whole)
	check("initiative tree", whole)
	check("project tree 2", `プロジェクト #2 本棚
├── イシュー #3 検索 [作業中]
│   ├── [x] 設計
│   ├── [ ] 実装
│   └── イシュー #4 検索欄 [待ち]
│       └── [ ] 確認
└── イシュー #5 公開 [やる]
`)
	const issue = `イシュー #3 検索 [作業中]
├── [x] 設計
├── [ ] 実装
└── イシュー #4 検索欄 [待ち]
    └── [ ] 確認
`
	check("issue tree 3", issue)
	check("issue tree", issue+"イシュー #5 公開 [やる]\n"+single)
	check("issue tree 4", "イシュー #4 検索欄 [待ち]\n└── [ ] 確認\n")
	run("issue", "archive", "3")
	run("issue", "archive", "5")
	check("issue tree", strings.Replace(issue, "[作業中]", "[作業中] [アーカイブ]", 1)+single)
	check("issue tree 5", "イシュー #5 公開 [やる] [アーカイブ]\n")
	if !strings.Contains(string(run("project", "tree", "2", "--all").(Text)), "#5 公開 [やる] [アーカイブ]") {
		t.Error("missing archived issue")
	}
	for _, command := range []string{"view tree 7", "issue tree 2", "issue tree 999", "tree 1", "issue tree 0", "project tree 2 extra"} {
		if _, err := Run(s, strings.Fields(command)); err == nil {
			t.Errorf("%s: expected error", command)
		}
	}
}
func TestTreeSingleLine(t *testing.T) {
	if got := treeLabel("A\nB\x1b[0m"); got != "A B [0m" {
		t.Fatal(got)
	}
}
