// Package cli exposes the same task operations as the Web and MCP transports.
package cli

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/s4na/kifu/internal/activity"
	"github.com/s4na/kifu/internal/app"
	"github.com/s4na/kifu/internal/calendar"
	"github.com/s4na/kifu/internal/comment"
	"github.com/s4na/kifu/internal/icons"
	"github.com/s4na/kifu/internal/issue"
	"github.com/s4na/kifu/internal/item"
	"github.com/s4na/kifu/internal/review"
	"github.com/s4na/kifu/internal/search"
)

//declscope:shared // CLI subcommands share the usage error classification.
var errUsage = errors.New("コマンドを確認してください。使い方は kifu --help で確認できます")

func Run(s app.Services, args []string) (any, error) {
	if len(args) == 3 && args[0] == "user" && args[1] == "password" {
		b, err := io.ReadAll(io.LimitReader(os.Stdin, 1027))
		if err != nil {
			return nil, err
		}
		return s.Accounts.SetPassword(args[2], strings.TrimSuffix(strings.TrimSuffix(string(b), "\n"), "\r"))
	}
	if len(args) == 1 && args[0] == "config" {
		return s.Config, nil
	}
	if len(args) > 0 && args[0] == "search" {
		var r search.SearchRequest
		fs := flag.NewFlagSet("kifu search", flag.ContinueOnError)
		fs.IntVar(&r.Offset, "offset", 0, "検索開始位置")
		if err := fs.Parse(args[1:]); err != nil {
			return nil, err
		}
		r.Query = strings.Join(fs.Args(), " ")
		return s.Search.Find(r)
	}
	if len(args) > 0 && args[0] == "tree" {
		return tree(s.Items, "", args[1:])
	}
	if len(args) < 2 {
		return nil, errUsage
	}
	kind, action := args[0], args[1]
	args = args[2:]
	fs := flag.NewFlagSet("kifu "+kind+" "+action, flag.ContinueOnError)
	switch kind {
	case "icon":
		if action != "search" {
			return nil, errUsage
		}
		var in icons.Query
		fs.IntVar(&in.Offset, "offset", 0, "検索開始位置")
		if err := fs.Parse(args); err != nil {
			return nil, err
		}
		in.Query = strings.Join(fs.Args(), " ")
		return icons.Search(in)
	case "work":
		return runWork(s.Items, s.Config.Me, action, fs, args)
	case "calendar":
		return runCalendar(s.Calendars, action, fs, args)
	case "activity":
		if action != "list" {
			return nil, errUsage
		}
		var f activity.ActivityFilter
		decimalFlag(fs, &f.ItemID, "item", "項目 ID")
		decimalFlag(fs, &f.Before, "before", "この履歴 ID より前")
		fs.StringVar(&f.Source, "source", "", "web, cli, mcp")
		if err := parse(fs, args); err != nil {
			return nil, err
		}
		return s.Activity.List(f)
	case "review":
		return runReview(s.Reviews, action, fs, args)
	case "issue", "project", "initiative", "view":
	default:
		return nil, errUsage
	}
	return runItem(s, kind, action, fs, args)
}

func runWork(items item.Service, user, action string, fs *flag.FlagSet, args []string) (any, error) {
	if user == "" && len(items.Users) == 1 {
		user = items.Users[0]
	}
	switch action {
	case "list":
		month := fs.String("month", time.Now().Format("2006-01"), "対象月")
		fs.StringVar(&user, "user", user, "メンバー")
		if err := parse(fs, args); err != nil {
			return nil, err
		}
		return items.Work(item.WorkQuery{Month: *month, User: user})
	case "create", "edit", "delete":
		var w item.WorkLog
		if action != "create" {
			id, err := targetID(args)
			if err != nil {
				return nil, err
			}
			args = args[1:]
			if action == "delete" {
				if len(args) != 0 {
					return nil, errUsage
				}
				return items.DeleteWork(item.WorkTarget{ID: id})
			}
			w, err = items.GetWork(id)
			if err != nil {
				return nil, err
			}
			user = w.User
		}
		fs.StringVar(&w.User, "user", user, "メンバー")
		fs.StringVar(&w.Start, "start", w.Start, "開始日時")
		fs.StringVar(&w.End, "end", w.End, "終了日時")
		fs.StringVar(&w.Note, "note", w.Note, "メモ")
		fs.Int64Var(&w.IssueID, "issue", w.IssueID, "イシュー ID（0 で解除）")
		if err := parse(fs, args); err != nil {
			return nil, err
		}
		return items.SaveWork(w)
	}
	return nil, errUsage
}

func runCalendar(calendars calendar.Service, action string, fs *flag.FlagSet, args []string) (any, error) {
	if action == "list" && len(args) == 0 {
		return calendars.ListCalendars(calendar.CalendarQuery{})
	}
	if action != "preview" {
		return nil, errUsage
	}
	var req calendar.PreviewRequest
	decimalFlag(fs, &req.ID, "id", "イシュー ID")
	fs.StringVar(&req.Due, "due", "", "初回の期限")
	fs.StringVar(&req.Recurrence, "recurrence", "", "繰り返し条件")
	if err := parse(fs, args); err != nil {
		return nil, err
	}
	return calendars.PreviewRecurrence(req)
}

func runItem(s app.Services, kind, action string, fs *flag.FlagSet, args []string) (any, error) {
	switch action {
	case "tree":
		if kind == "view" {
			return nil, errUsage
		}
		return tree(s.Items, kind, args)
	case "list":
		query := fs.String("query", "", "絞り込み条件")
		if err := parse(fs, args); err != nil {
			return nil, err
		}
		return s.Items.List(item.Filter{Kind: kind, Query: *query})
	case "create":
		return save(s.Items, item.Item{Kind: kind}, fs, args)
	}
	id, err := targetID(args)
	if err != nil {
		return nil, err
	}
	args = args[1:]
	if kind == "view" && action == "run" && len(args) == 0 {
		return s.RunView(app.SavedView{ID: id})
	}
	// Check the kind even for actions whose service accepts only an ID.
	i, err := s.Items.Get(kind, id)
	if err != nil {
		return nil, err
	}
	return runItemAction(s, i, kind, action, id, fs, args)
}

func runItemAction(s app.Services, i item.Item, kind, action string, id int64, fs *flag.FlagSet, args []string) (any, error) {
	switch action {
	case "archive":
		reason := fs.String("reason", "", "アーカイブ理由")
		if err := parse(fs, args); err != nil {
			return nil, err
		}
		return s.Items.Archive(item.Archive{ID: id, Archived: true, Reason: *reason})
	case "edit":
		return save(s.Items, i, fs, args)
	case "comment":
		if kind == "view" {
			return nil, errUsage
		}
		body := fs.String("body", "", "コメント本文")
		var thread int64
		decimalFlag(fs, &thread, "reply-to", "返信先のスレッドの先頭コメント ID")
		if err := parse(fs, args); err != nil {
			return nil, err
		}
		return s.Comments.Add(comment.NewComment{ItemID: id, Body: *body, ThreadID: thread})
	case "check", "uncheck":
		if kind != "issue" {
			return nil, errUsage
		}
		c := item.TodoCheck{ID: id, Version: i.Version, Index: -1, Done: action == "check"}
		decimalFlag(fs, &c.Index, "index", "TODO の位置（0 から数える）")
		fs.StringVar(&c.Title, "title", "", "対象の TODO のタイトル")
		decimalFlag(fs, &c.Version, "version", "取得時の版番号")
		if err := parse(fs, args); err != nil {
			return nil, err
		}
		if c.Version != i.Version {
			return nil, item.ErrConflict
		}
		return s.Items.CheckTodo(c)
	}
	if len(args) != 0 {
		return nil, errUsage
	}
	switch action {
	case "show":
		return i, nil
	case "restore":
		return s.Items.Archive(item.Archive{ID: id, Archived: false})
	case "comments":
		if kind != "view" {
			return s.Comments.List(comment.CommentTarget{ItemID: id})
		}
	}
	return nil, errUsage
}

func runReview(s review.Service, action string, fs *flag.FlagSet, args []string) (any, error) {
	switch action {
	case "wait":
		if err := fs.Parse(args); err != nil {
			return nil, err
		}
		return s.Wait(context.Background(), review.WaitRequest{Keys: fs.Args()}, 30*time.Minute)
	case "list":
		var f review.ReviewFilter
		decimalFlag(fs, &f.IssueID, "issue", "イシュー ID")
		decimalFlag(fs, &f.ID, "id", "確認事項の ID")
		fs.StringVar(&f.Query, "query", "", "キーワード、platform:、path:、state:、answered: で検索")
		fs.StringVar(&f.State, "state", "", "pending（既定）, answered, all")
		if err := parse(fs, args); err != nil {
			return nil, err
		}
		return s.List(f)
	case "create":
		var r review.NewReview
		decimalFlag(fs, &r.IssueID, "issue", "イシュー ID")
		fs.StringVar(&r.ReviewerID, "reviewer", "", "回答者の名簿 ID（指定した本人だけが Web で回答できます）")
		fs.StringVar(&r.Platform, "platform", "", "config にあるプラットフォーム ID")
		fs.StringVar(&r.Path, "path", "", "参照先の相対パスまたは HTTPS URL")
		fs.StringVar(&r.Question, "question", "", "質問")
		fs.StringVar(&r.Body, "body", "", "判断に使う資料")
		fs.StringVar(&r.Format, "format", "", "text（既定）, html, ui（1行1部品のJSON）")
		fs.StringVar(&r.Kind, "kind", "", "approval（既定）, choice, text")
		fs.Func("choices", "説明・実行指示付き候補の JSON 配列。作成前に kifu skill get review を参照", func(v string) error {
			return json.Unmarshal([]byte(v), &r.Choices)
		})
		fs.Func("option", "choice の選択肢（選択肢ごとに指定）", func(v string) error {
			r.Options = append(r.Options, v)
			return nil
		})
		decimalFlag(fs, &r.PreviousID, "previous", "再確認する回答済みの確認事項の ID")
		if err := parse(fs, args); err != nil {
			return nil, err
		}
		return s.Create(r)
	case "answer":
		var a review.AnswerReview
		fs.StringVar(&a.Answer, "answer", "", "回答（approve または return、選択肢、自由記述）")
		fs.StringVar(&a.Reason, "reason", "", "理由")
		if len(args) == 1 && (args[0] == "--help" || args[0] == "-h") {
			return nil, fs.Parse(args)
		}
		id, err := targetID(args)
		if err != nil {
			return nil, err
		}
		a.ID = id
		if err := parse(fs, args[1:]); err != nil {
			return nil, err
		}
		return s.Answer(a)
	default:
		return nil, errUsage
	}
}

//declscope:shared // CLI subcommands accept the same target identifier syntax.
func targetID(args []string) (int64, error) {
	if len(args) == 0 {
		return 0, errUsage
	}
	id, err := strconv.ParseInt(args[0], 10, 64)
	if err != nil || id <= 0 {
		return 0, errors.New("操作の後に正の整数で ID を指定してください")
	}
	return id, nil
}

// Bind flags to the current values so omitted fields survive an edit.
// Save compares the version with SQLite, including when no --version was given.
func save(s item.Service, i item.Item, fs *flag.FlagSet, args []string) (item.Item, error) {
	fs.StringVar(&i.Title, "title", i.Title, "タイトル")
	if i.Kind != "view" {
		fs.StringVar(&i.PlannedStart, "planned-start", i.PlannedStart, "作業予定の開始日（YYYY-MM-DD）")
		fs.StringVar(&i.PlannedEnd, "planned-end", i.PlannedEnd, "作業予定の終了日（YYYY-MM-DD）")
	}
	expected := i.Version
	if i.ID != 0 {
		decimalFlag(fs, &expected, "version", "取得時の版番号")
	}
	if i.Kind == "issue" || i.Kind == "project" {
		decimalFlag(fs, &i.Parent, "parent", "親の ID（0 で解除）")
	}
	switch i.Kind {
	case "issue":
		fs.StringVar(&i.Body, "body", i.Body, "本文")
		fs.StringVar(&i.Status, "status", i.Status, strings.Join(issue.Statuses(), ", "))
		fs.StringVar(&i.Recurrence, "recurrence", i.Recurrence, "繰り返し（daily, weekdays, business, weekly, monthly, yearly。例 monthly;day=25;adjust=previous、空文字で解除。期限が必要です）")
		fs.StringVar(&i.ResumeDate, "resume-date", i.ResumeDate, "再開予定日（YYYY-MM-DD、空文字で解除）")
		fs.StringVar(&i.ReleaseDate, "release-date", i.ReleaseDate, "リリース日（YYYY-MM-DD、空文字で解除）")
		fs.Func("related-urls", "関連URLの JSON 配列（[] で解除）", func(v string) error {
			if json.Unmarshal([]byte(v), &i.RelatedURLs) != nil || i.RelatedURLs == nil {
				return errors.New("関連URLの配列を指定してください")
			}
			return nil
		})
		fs.StringVar(&i.Due, "due", i.Due, "期限（YYYY-MM-DD、空文字で解除）")
		fs.Func("tags", "カンマ区切りのタグ（空文字で解除）", func(v string) error {
			i.Tags = nil
			if v != "" {
				for tag := range strings.SplitSeq(v, ",") {
					i.Tags = append(i.Tags, strings.TrimSpace(tag))
				}
			}
			return nil
		})
		fs.Func("assignments", "担当者と実績工数の JSON 配列（[] で解除）", func(v string) error {
			dec := json.NewDecoder(strings.NewReader(v))
			dec.DisallowUnknownFields()
			if !json.Valid([]byte(v)) || dec.Decode(&i.Assignments) != nil || i.Assignments == nil {
				return errors.New("user と actual_hours を持つ配列を指定してください")
			}
			return nil
		})
		fs.Func("todos", "TODO 全体の JSON 配列（[] で解除）", func(v string) error {
			var todos []issue.Todo
			dec := json.NewDecoder(strings.NewReader(v))
			dec.DisallowUnknownFields()
			if !json.Valid([]byte(v)) || dec.Decode(&todos) != nil || todos == nil {
				return errors.New("title と done を持つ TODO の配列を指定してください")
			}
			i.Todos = todos
			return nil
		})
	case "view":
		if i.ID == 0 {
			i.Mode = "list"
		}
		fs.StringVar(&i.Mode, "display", i.Mode, "list, kanban, schedule, gantt")
		fs.StringVar(&i.Query, "query", i.Query, "絞り込み条件")
	}
	// Help and parse errors must not print the existing title, body or query.
	fs.VisitAll(func(f *flag.Flag) { f.DefValue = "" })
	if err := parse(fs, args); err != nil {
		return item.Item{}, err
	}
	if expected != i.Version {
		return item.Item{}, item.ErrConflict
	}
	changed := false
	fs.Visit(func(f *flag.Flag) {
		if f.Name != "version" {
			changed = true
		}
	})
	if !changed {
		return item.Item{}, errors.New("作成または更新する項目を指定してください")
	}
	return s.Save(i)
}

// The default integer flags interpret zero-padded IDs as octal.
func decimalFlag[T int | int64](fs *flag.FlagSet, dst *T, name, usage string) {
	fs.Func(name, usage, func(raw string) error {
		n, err := strconv.ParseInt(raw, 10, 64)
		if err != nil || n < 0 || int64(T(n)) != n {
			return errors.New("0 以上の 10 進数を指定してください")
		}
		*dst = T(n)
		return nil
	})
}

//declscope:shared // CLI subcommands share flag parsing and help handling.
func parse(fs *flag.FlagSet, args []string) error {
	if err := fs.Parse(args); err != nil {
		return err
	}
	if fs.NArg() != 0 {
		return fmt.Errorf("余分な引数があります: %q", fs.Arg(0))
	}
	return nil
}
