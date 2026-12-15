package mcp

import (
	"context"
	"encoding/json"
	"path/filepath"
	"testing"

	"github.com/modelcontextprotocol/go-sdk/mcp"
	"github.com/s4na/kifu/internal/app"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

func TestSaveAndList(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	db, err := sqlite.Open(filepath.Join(t.TempDir(), "test.sqlite3"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	server, err := New(app.New(db), "test")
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
	data, err := json.Marshal(call("list_items", map[string]any{"query": "status:backlog"}))
	if err != nil {
		t.Fatal(err)
	}
	var rows Results
	if err := json.Unmarshal(data, &rows); err != nil {
		t.Fatal(err)
	}
	if len(rows.Items) != 1 || rows.Items[0].Title != "Draft" {
		t.Fatalf("unexpected response: %s", data)
	}
}
