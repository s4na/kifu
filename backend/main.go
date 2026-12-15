package main

import (
	"context"
	"embed"
	"encoding/json"
	"github.com/modelcontextprotocol/go-sdk/mcp"
	"go.yaml.in/yaml/v3"
	"io/fs"
	"log"
	"net/http"
	"os"
	"time"
)

var version = "dev"

//go:embed dist
var assets embed.FS

func tool[I, O any](server *mcp.Server, name, description string, fn func(I) (O, error)) {
	mcp.AddTool(server, &mcp.Tool{Name: name, Description: description}, func(_ context.Context, _ *mcp.CallToolRequest, in I) (*mcp.CallToolResult, O, error) {
		out, err := fn(in)
		return nil, out, err
	})
}

type Results struct {
	Items []Item `json:"items"`
}

func (s Store) mcpServer() *mcp.Server {
	server := mcp.NewServer(&mcp.Implementation{Name: "kifu", Version: version}, &mcp.ServerOptions{Capabilities: &mcp.ServerCapabilities{Extensions: map[string]any{skillsExtension: map[string]any{}}}})
	if err := registerSkills(server); err != nil {
		panic(err)
	}
	tool(server, "list_items", "Read initiatives, projects, issues and views. Use query archived:all to include archived items.", func(f Filter) (Results, error) { rows, err := s.list(f); return Results{rows}, err })
	tool(server, "save_item", "Create without id or fully replace an existing item by id. Read first and preserve unchanged fields. Archive state is separate.", s.save)
	tool(server, "archive_item", "Archive or restore one item without changing its status or children.", s.archive)
	tool(server, "list_comments", "Read comments in posting order. Replies reference the root comment via thread_id.", s.comments)
	tool(server, "add_comment", "Start a thread on an initiative, project or issue, or reply to a root comment.", s.addComment)
	return server
}
func endpoint[I, O any](fn func(I) (O, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Content-Type") != "application/json" {
			http.Error(w, "JSON required", 415)
			return
		}
		var in I
		decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20))
		decoder.DisallowUnknownFields()
		if err := decoder.Decode(&in); err != nil {
			http.Error(w, err.Error(), 400)
			return
		}
		out, err := fn(in)
		if err != nil {
			http.Error(w, err.Error(), 400)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(out)
	}
}
func main() {
	mode, port := os.Getenv("KIFU_ENV"), os.Getenv("PORT")
	path := "/data/kifu.sqlite3"
	switch mode {
	case "production", "development", "test":
	case "demo":
		path = "/demo/kifu.sqlite3"
	default:
		log.Fatal("Use bin/kifu")
	}
	cfg := map[string]struct {
		Query string `yaml:"default_query"`
	}{}
	if b, err := os.ReadFile("/kifu.yaml"); err == nil {
		if err := yaml.Unmarshal(b, &cfg); err != nil {
			log.Fatal(err)
		}
	} else if !os.IsNotExist(err) {
		log.Fatal(err)
	}
	s, err := openStore(path)
	if err != nil {
		log.Fatal(err)
	}
	defer s.Close()
	if mode == "demo" {
		if err := s.resetDemo(demoYAML); err != nil {
			log.Fatal(err)
		}
	}
	if len(os.Args) > 1 && os.Args[1] == "mcp" {
		if err := s.mcpServer().Run(context.Background(), &mcp.StdioTransport{}); err != nil {
			log.Fatal(err)
		}
		return
	}
	files, err := fs.Sub(assets, "dist")
	if err != nil {
		log.Fatal(err)
	}
	mux := http.NewServeMux()
	reload := reloadHandler(os.Getenv("KIFU_GENERATION"))
	mux.Handle("GET /api/reload", reload)
	mux.Handle("POST /api/reload", reload)
	mux.Handle("GET /", http.FileServerFS(files))
	mux.HandleFunc("GET /design", func(w http.ResponseWriter, r *http.Request) {
		http.ServeFileFS(w, r, files, "design.html")
	})
	designRedirect := http.RedirectHandler("/design", http.StatusPermanentRedirect)
	mux.Handle("GET /design.html", designRedirect)
	mux.Handle("GET /design/{$}", designRedirect)
	mux.HandleFunc("GET /api/config", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]string{"mode": mode, "query": cfg[mode].Query})
	})
	if mode == "demo" {
		mux.HandleFunc("POST /api/demo/reset", endpoint(func(struct{}) (struct{}, error) {
			return struct{}{}, s.resetDemo(demoYAML)
		}))
	}
	mux.HandleFunc("POST /api/comments", endpoint(s.comments))
	mux.HandleFunc("POST /api/comment", endpoint(s.addComment))
	mux.HandleFunc("POST /api/list", endpoint(s.list))
	mux.HandleFunc("POST /api/save", endpoint(s.save))
	mux.HandleFunc("POST /api/archive", endpoint(s.archive))
	mux.HandleFunc("POST /api/move", endpoint(s.move))
	mux.HandleFunc("POST /api/check", endpoint(s.checkTodo))
	if os.Getenv("KIFU_VOICE") == "stdio" {
		mux.HandleFunc("POST /api/voice", voiceHandler(os.Stdin, os.Stdout))
	} else {
		mux.HandleFunc("POST /api/voice", func(w http.ResponseWriter, r *http.Request) {
			http.Error(w, "音声入力には Mac の Command Line Tools が必要です。", 503)
		})
	}
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Host != "127.0.0.1:"+port && r.Host != "localhost:"+port {
			http.Error(w, "Invalid host", 403)
			return
		}
		w.Header().Set("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'")
		mux.ServeHTTP(w, r)
	})
	log.Printf("棋譜 (%s) http://127.0.0.1:%s", mode, port)
	server := http.Server{Addr: ":" + port, Handler: http.NewCrossOriginProtection().Handler(handler), ReadHeaderTimeout: 5 * time.Second}
	if err := serve(&server); err != nil {
		log.Fatal(err)
	}
}
