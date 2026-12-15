package http

import (
	"encoding/json"
	"io/fs"
	"log"
	"net/http"
	"os"
	"time"

	"github.com/s4na/kifu/internal/app"
)

func Run(s app.Services, files fs.FS, mode, port, query string) error {
	handler := routes(s, files, mode, port, query)
	log.Printf("棋譜 (%s) http://127.0.0.1:%s", mode, port)
	server := http.Server{Addr: ":" + port, Handler: handler, ReadHeaderTimeout: 5 * time.Second}
	return serve(&server)
}

func routes(s app.Services, files fs.FS, mode, port, query string) http.Handler {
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
		json.NewEncoder(w).Encode(map[string]string{"mode": mode, "query": query})
	})
	if mode == "demo" {
		mux.HandleFunc("POST /api/demo/reset", endpoint(func(struct{}) (struct{}, error) {
			return struct{}{}, s.ResetDemo()
		}))
	}
	mux.HandleFunc("POST /api/comments", endpoint(s.Comments.List))
	mux.HandleFunc("POST /api/comment", endpoint(s.Comments.Add))
	mux.HandleFunc("POST /api/list", endpoint(s.Items.List))
	mux.HandleFunc("POST /api/save", endpoint(s.Items.Save))
	mux.HandleFunc("POST /api/archive", endpoint(s.Items.Archive))
	mux.HandleFunc("POST /api/move", endpoint(s.Board.Move))
	mux.HandleFunc("POST /api/check", endpoint(s.Board.CheckTodo))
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
	return http.NewCrossOriginProtection().Handler(handler)
}
