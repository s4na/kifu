package cli

import (
	"errors"
	"flag"
	"path/filepath"
	"strconv"
	"strings"
	"testing"

	"github.com/s4na/kifu/internal/app"
	"github.com/s4na/kifu/internal/comment"
	"github.com/s4na/kifu/internal/icons"
	"github.com/s4na/kifu/internal/item"
	"github.com/s4na/kifu/internal/persistence/sqlite"
	"github.com/s4na/kifu/internal/review"
)

func TestIconSearch(t *testing.T) {
	result, err := Run(app.Services{}, []string{"icon", "search", "調査"})
	if err != nil {
		t.Fatal(err)
	}
	found := result.(icons.Results)
	if len(found.Icons) == 0 || found.Icons[0] != ":search:" {
		t.Fatal(found)
	}
}

func TestTaskCommands(t *testing.T) {
	db, err := sqlite.Open(filepath.Join(t.TempDir(), "tasks.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	s := app.New(db.WithSource("cli"))
	if err := s.Configure("test", []byte(`auth: {password: true}
directory:
  users: [{id: 'google:2', nickname: 'ＸＸＸ　ＸＸ'}]
  logins: {reviewer: 'google:2'}
`)); err != nil {
		t.Fatal(err)
	}
	run := func(args ...string) any {
		t.Helper()
		got, err := Run(s, args)
		if err != nil {
			t.Fatal(args, err)
		}
		return got
	}
	id := func(i item.Item) string { return strconv.FormatInt(i.ID, 10) }
	initiative := run("initiative", "create", "--title", "読書").(item.Item)
	project := run("project", "create", "--title", "本棚", "--parent", id(initiative)).(item.Item)
	task := run("issue", "create", "--parent", id(project), "--title", "検索", "--body", "手順\nを確認", "--tags", "検索,UI", "--todos", `[{"title":"確認","done":false}]`).(item.Item)
	sub := run("issue", "create", "--title", "子", "--parent", id(task), "--status", "todo").(item.Item)
	view := run("view", "create", "--title", "作業中", "--display", "schedule", "--query", "under:"+id(initiative)+" status:todo").(item.Item)
	edited := run("issue", "edit", id(task), "--status", "todo", "--due", "2027-01-01", "--release-date", "2027-01-08", "--version", "1").(item.Item)
	if edited.Version != 2 || edited.Parent != project.ID || edited.Body != task.Body || len(edited.Tags) != 2 || len(edited.Todos) != 1 {
		t.Fatal(edited)
	}
	rows := run("view", "run", id(view)).(app.ViewResult)
	if rows.View.Mode != "schedule" || len(rows.Items) != 1 || rows.Items[0].ID != task.ID {
		t.Fatal(rows)
	}
	for _, args := range [][]string{
		{"issue", "edit", id(task), "--version", "1", "--title", "古い"},
		{"issue", "check", id(task), "--index", "0", "--title", "別のTodo"},
	} {
		if _, err := Run(s, args); !errors.Is(err, item.ErrConflict) {
			t.Fatalf("%v: %v", args, err)
		}
	}
	run("issue", "check", id(task), "--index", "0", "--title", "確認", "--version", "2")
	saved := run("issue", "show", id(task)).(item.Item)
	if !saved.Todos[0].Done || saved.Title != task.Title || saved.Status != "todo" || saved.Version != 3 {
		t.Fatal(saved)
	}
	run("issue", "uncheck", id(task), "--index", "0", "--title", "確認")
	cleared := run("issue", "edit", id(task), "--due", "", "--tags", "", "--body", "", "--parent", "0").(item.Item)
	if cleared.Todos[0].Done || cleared.Parent != 0 || cleared.Due != "" || len(cleared.Tags) > 0 || cleared.Body != "" {
		t.Fatal(cleared)
	}

	root := run("project", "comment", id(project), "--body", "確認").(comment.Comment)
	run("project", "comment", id(project), "--body", "返信", "--reply-to", strconv.FormatInt(root.ID, 10))
	comments := run("project", "comments", id(project)).(comment.CommentList)
	if len(comments.Comments) != 2 || comments.Comments[1].ThreadID != root.ID {
		t.Fatal(comments)
	}

	question := run("review", "create", "--issue", id(task), "--question", "並び順は？",
		"--kind", "choice", "--option", "新着順", "--option", "書名順",
		"--format", "html", "--body", "<p>初期表示</p>").(review.Review)
	rid := strconv.FormatInt(question.ID, 10)
	run("review", "answer", rid, "--answer", "書名順", "--reason", "探しやすい")
	next := run("review", "create", "--issue", id(task), "--question", "この順で公開しますか？", "--previous", rid, "--reviewer", "google:2").(review.Review)
	if next.ReviewerID != "google:2" || next.RequesterID != "" {
		t.Fatal(next)
	}
	if _, err := Run(s, []string{"review", "answer", strconv.FormatInt(next.ID, 10), "--answer", "approve"}); err == nil {
		t.Fatal("回答者が指定された依頼に CLI から回答できた")
	}
	pending := run("review", "list").(review.ReviewList)
	if len(pending.Reviews) != 1 || pending.Reviews[0].ID != next.ID || next.PreviousID != question.ID {
		t.Fatal(pending)
	}
	answered := run("review", "list", "--issue", id(task), "--id", rid, "--state", "answered").(review.ReviewList)
	if len(answered.Reviews) != 1 || answered.Reviews[0].Answer != "書名順" || answered.Reviews[0].Reason != "探しやすい" ||
		answered.Reviews[0].Format != "html" || answered.Reviews[0].Body != "<p>初期表示</p>" {
		t.Fatal(answered)
	}

	run("issue", "archive", id(task))
	if active := run("issue", "list").([]item.Item); len(active) != 1 || active[0].ID != sub.ID {
		t.Fatal(active)
	}
	if archived := run("issue", "list", "--query", "archived:true").([]item.Item); len(archived) != 1 || archived[0].ID != task.ID {
		t.Fatal(archived)
	}
	run("issue", "restore", id(task))
	if got := run("issue", "show", id(task)).(item.Item); got.Archived != "" {
		t.Fatal(got)
	}
}

func TestInvalidArgumentsDoNotChangeItems(t *testing.T) {
	db, err := sqlite.Open(filepath.Join(t.TempDir(), "tasks.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	s := app.New(db)
	if _, err := s.Items.Save(item.Item{Kind: "issue", Title: "元の項目"}); err != nil {
		t.Fatal(err)
	}
	for _, args := range [][]string{
		{"issue", "edit", "0", "--title", "新規"},
		{"project", "archive", "1"},
		{"issue", "edit", "1", "--version", "1"},
		{"issue", "edit", "1", "--title", "誤り", "余分な引数"},
		{"issue", "edit", "1", "--todos", `[{"title":"確認","don":true}]`},
		{"issue", "edit", "1", "--todos", "[] []"},
		{"issue", "edit", "1", "--todos", "null"},
		{"issue", "archive", "1", "--mode", "test"},
		{"view", "run", "1"},
	} {
		if _, err := Run(s, args); err == nil {
			t.Fatalf("accepted %q", args)
		}
	}
	rows, err := s.Items.List(item.Filter{Query: "archived:all"})
	if err != nil || len(rows) != 1 || rows[0].Version != 1 || rows[0].Archived != "" {
		t.Fatal(rows, err)
	}
}

func TestZeroPaddedParentUsesDecimalID(t *testing.T) {
	db, err := sqlite.Open(filepath.Join(t.TempDir(), "tasks.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	s := app.New(db)
	for range 10 {
		if _, err := s.Items.Save(item.Item{Kind: "issue", Title: "親候補"}); err != nil {
			t.Fatal(err)
		}
	}
	child, err := Run(s, []string{"issue", "create", "--title", "子", "--parent", "010"})
	if err != nil || child.(item.Item).Parent != 10 {
		t.Fatal(child, err)
	}
}

func TestEditHelpOmitsStoredValues(t *testing.T) {
	fs := flag.NewFlagSet("edit", flag.ContinueOnError)
	var output strings.Builder
	fs.SetOutput(&output)
	i := item.Item{Kind: "issue", ID: 1, Title: "保存済みのタイトル", Body: "保存済みの本文"}
	_, err := save(item.Service{}, i, fs, []string{"--help"})
	if !errors.Is(err, flag.ErrHelp) || strings.Contains(output.String(), "保存済み") {
		t.Fatal(err, output.String())
	}
}
