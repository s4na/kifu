package mcp

import (
	"encoding/json"
	"path/filepath"
	"slices"
	"testing"

	"github.com/modelcontextprotocol/go-sdk/mcp"
	"github.com/s4na/kifu/internal/activity"
	"github.com/s4na/kifu/internal/app"
	"github.com/s4na/kifu/internal/item"
	"github.com/s4na/kifu/internal/persistence/sqlite"
	"github.com/s4na/kifu/internal/review"
)

func TestTaskTools(t *testing.T) {
	ctx := t.Context()
	db, err := sqlite.Open(filepath.Join(t.TempDir(), "test.sqlite3"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	services := app.New(db.WithSource("mcp"))
	if err := services.Configure("test", []byte(`test:
  default_query: status:done
auth: {password: true}
directory:
  users: [{id: 'google:2', nickname: 'ＸＸＸ　ＸＸ'}]
  logins: {reviewer: 'google:2'}
review_platforms:
  jira:
    base_url: https://example.org/browse/
    path_pattern: '[A-Z]+-[0-9]+'
`)); err != nil {
		t.Fatal(err)
	}
	server, err := New(services, "test")
	if err != nil {
		t.Fatal(err)
	}
	a, b := mcp.NewInMemoryTransports()
	session, err := server.Connect(ctx, a, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer session.Close()
	client := mcp.NewClient(&mcp.Implementation{Name: "test", Version: "1"}, nil)
	peer, err := client.Connect(ctx, b, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer peer.Close()
	checkTodoSchema(t, peer)
	call := func(name string, args map[string]any) any {
		t.Helper()
		result, err := peer.CallTool(ctx, &mcp.CallToolParams{Name: name, Arguments: args})
		if err != nil {
			t.Fatal(err)
		}
		if result.IsError {
			t.Fatalf("%s failed: %v", name, result.Content)
		}
		return result.StructuredContent
	}
	call("save_item", map[string]any{"kind": "issue", "title": "Draft"})
	decode := func(value, dest any) {
		t.Helper()
		data, err := json.Marshal(value)
		if err != nil {
			t.Fatal(err)
		}
		if err := json.Unmarshal(data, dest); err != nil {
			t.Fatal(err)
		}
	}
	var iconResults struct{ Icons []string }
	decode(call("search_icons", map[string]any{"query": "不具合"}), &iconResults)
	if len(iconResults.Icons) == 0 || iconResults.Icons[0] != ":bug:" {
		t.Fatal(iconResults)
	}
	call("list_calendars", map[string]any{})
	var preview struct{ Dates []string }
	decode(call("preview_recurrence", map[string]any{"due": "2027-01-08", "recurrence": "business"}), &preview)
	if len(preview.Dates) != 5 || preview.Dates[0] != "2027-01-12" {
		t.Fatal(preview)
	}
	var rows Results
	decode(call("list_items", map[string]any{"query": "status:backlog"}), &rows)
	if len(rows.Items) != 1 || rows.Items[0].Title != "Draft" || rows.Items[0].Version != 1 {
		t.Fatalf("unexpected response: %+v", rows)
	}
	draft := rows.Items[0]
	call("save_item", map[string]any{"id": draft.ID, "version": draft.Version, "kind": draft.Kind, "title": "Updated"})
	draft.Title = "Outdated"
	result, err := peer.CallTool(ctx, &mcp.CallToolParams{Name: "save_item", Arguments: draft})
	if err != nil || !result.IsError {
		t.Fatal("stale save_item", result, err)
	}

	var cfg app.Config
	decode(call("get_config", map[string]any{}), &cfg)
	if cfg.Directory != nil || cfg.Mode != "test" || cfg.Query != "status:done" || len(cfg.Platforms) != 3 || cfg.Platforms[2].ID != "jira" || cfg.Platforms[2].PathPattern == "" {
		t.Fatal(cfg)
	}
	var task, view item.Item
	decode(call("save_item", map[string]any{"kind": "issue", "title": "確認", "status": "todo", "todos": []any{map[string]any{"title": "表示", "done": false}}}), &task)
	decode(call("save_item", map[string]any{"kind": "view", "title": "一覧", "mode": "list", "query": "status:todo"}), &view)
	check := map[string]any{"id": task.ID, "version": task.Version, "index": 0, "title": "表示", "done": true}
	call("check_todo", check)
	check["done"] = false
	if stale, err := peer.CallTool(ctx, &mcp.CallToolParams{Name: "check_todo", Arguments: check}); err != nil || !stale.IsError {
		t.Fatal("stale check_todo", stale, err)
	}
	var found app.ViewResult
	decode(call("run_view", map[string]any{"id": view.ID}), &found)
	if found.View.ID != view.ID || len(found.Items) != 1 || found.Items[0].ID != task.ID || !found.Items[0].Todos[0].Done || found.Items[0].Version != 2 {
		t.Fatal(found)
	}
	var question review.Review
	decode(call("create_review", map[string]any{
		"issue_id": task.ID, "reviewer_id": "google:2", "path": "https://example.org/browse/TEAM-1?share=1", "question": "表示順は？", "kind": "choice", "options": []string{"新着順", "書名順"},
	}), &question)
	if question.Platform != "jira" || question.Path != "TEAM-1" || question.ReviewerID != "google:2" || question.RequesterID != "" {
		t.Fatal(question)
	}
	var pending review.ReviewList
	decode(call("list_reviews", map[string]any{"query": "platform:jira 表示順"}), &pending)
	var events activity.ActivityList
	decode(call("list_activity", map[string]any{"source": "mcp", "item_id": task.ID}), &events)
	if len(events.Activities) != 3 || events.Activities[0].Action != "review" || events.Activities[1].Action != "check" {
		t.Fatal(events)
	}
	if len(pending.Reviews) != 1 || pending.Reviews[0].ID != question.ID || pending.Reviews[0].IssueID != task.ID || len(pending.Reviews[0].Options) != 2 {
		t.Fatal(pending)
	}

	choices := []review.Choice{{Label: "新着順", Description: "新刊が先頭", Instruction: "新着順にする"}, {Label: "書名順", Description: "名前で探す", Instruction: "書名順にする"}}
	var q review.Review
	decode(call("create_review", map[string]any{"issue_id": task.ID, "reviewer_id": "google:2", "question": "順番は？", "choices": choices}), &q)
	if q.WaitKey == "" || q.Guidance == "" {
		t.Fatal("missing wait instructions")
	}
	input := review.AnswerReview{ID: q.ID, CreatedAt: q.CreatedAt, Answer: "書名順", Intent: "execute"}
	if _, err := services.Reviews.Answer(input); err == nil {
		t.Fatal("accepted anonymous decision")
	}
	member, err := services.ForMember("google:2")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := member.Reviews.Answer(input); err != nil {
		t.Fatal(err)
	}
	var delivery review.Delivery
	decode(call("wait_reviews", map[string]any{"keys": []string{q.WaitKey}}), &delivery)
	if delivery.Intent != "execute" || len(delivery.Messages) != 1 || delivery.Messages[0].Label != "書名順" {
		t.Fatal(delivery)
	}

	call("archive_item", map[string]any{"id": task.ID, "archived": true, "reason": "merged"})
	call("archive_item", map[string]any{"id": task.ID, "archived": false})
	decode(call("list_activity", map[string]any{"item_id": task.ID}), &events)
	if len(events.Activities) < 2 || events.Activities[1].Reason != "merged" {
		t.Fatal(events)
	}
}

func checkTodoSchema(t *testing.T, peer *mcp.ClientSession) {
	t.Helper()
	tools, err := peer.ListTools(t.Context(), nil)
	if err != nil {
		t.Fatal(err)
	}
	for _, tool := range tools.Tools {
		if tool.Name != "check_todo" {
			continue
		}
		data, err := json.Marshal(tool.InputSchema)
		if err != nil {
			t.Fatal(err)
		}
		var schema struct {
			Type       string
			Required   []string
			Properties map[string]struct{ Type string }
		}
		if err := json.Unmarshal(data, &schema); err != nil {
			t.Fatal(err)
		}
		if schema.Type != "object" {
			t.Fatal("expected an object", string(data))
		}
		for key, kind := range map[string]string{"id": "integer", "version": "integer", "index": "integer", "title": "string", "done": "boolean"} {
			if !slices.Contains(schema.Required, key) || schema.Properties[key].Type != kind {
				t.Errorf("check_todo requires %s as %s, got %s", key, kind, data)
			}
		}
		return
	}
	t.Fatal("missing check_todo")
}
