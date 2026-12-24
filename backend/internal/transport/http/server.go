package http

import (
	"io/fs"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/s4na/kifu/internal/app"
)

func Run(s app.Services, files fs.FS, mode, port, dataDir string) error {
	handler := routes(s, files, mode, port, dataDir)
	log.Printf("棋譜 (%s) http://127.0.0.1:%s", mode, port)
	server := http.Server{Addr: ":" + port, Handler: handler, ReadHeaderTimeout: 5 * time.Second}
	return serve(&server)
}

//declscope:shared // Server startup and HTTP tests need identical route registration.
func routes(s app.Services, files fs.FS, mode, port, dataDir string) http.Handler {
	mux := http.NewServeMux()
	pageRoutes(mux, files, s)
	imageRoutes(mux, filepath.Join(dataDir, "images", "issues"))
	reload := reloadHandler(os.Getenv("KIFU_GENERATION"), s.DataVersion)
	mux.Handle("GET /api/reload", reload)
	mux.Handle("POST /api/reload", reload)
	mux.Handle("GET /", staticFiles(files))
	mux.HandleFunc("GET /design", func(w http.ResponseWriter, r *http.Request) {
		http.ServeFileFS(w, r, files, "design.html")
	})
	designRedirect := http.RedirectHandler("/design", http.StatusPermanentRedirect)
	mux.Handle("GET /design.html", designRedirect)
	mux.Handle("GET /design/{$}", designRedirect)
	for _, route := range JSONRoutes() {
		mux.HandleFunc(route.Method+" "+route.Path, withMember(s, route.handler))
	}
	if mode == "demo" {
		mux.HandleFunc("POST /api/demo/reset", endpoint(func(struct{}) (struct{}, error) {
			return struct{}{}, s.ResetDemo()
		}))
	}
	var codex http.HandlerFunc
	if os.Getenv("KIFU_VOICE") == "stdio" {
		codex = codexHandler(os.Stdin, os.Stdout)
	} else {
		codex = func(w http.ResponseWriter, r *http.Request) {
			http.Error(w, "音声入力とチャットには Mac の Command Line Tools が必要です。", 503)
		}
	}
	mux.HandleFunc("POST /api/chat", codex)
	mux.HandleFunc("POST /api/voice", codex)
	mux.HandleFunc("POST /api/voice/status", codex)
	if s.Collaboration.Enabled {
		b := &broker{sessions: map[string]*participant{}}
		mux.Handle("POST /api/collaboration", b.signal(s))
		if s.Collaboration.Transport == "websocket" {
			mux.HandleFunc("GET /api/collaboration/socket", b.socket)
		}
	}
	auth := newAuthenticator(s)
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		local := r.Host == "127.0.0.1:"+port || r.Host == "localhost:"+port
		host := s.Auth.Host
		if !local && !(auth != nil && host != "" && r.Host == host && (r.TLS != nil || r.Header.Get("X-Forwarded-Proto") == "https")) {
			http.Error(w, "Invalid host", 403)
			return
		}
		if auth != nil && !(local && r.Method == http.MethodGet && r.URL.Path == "/api/reload" && r.URL.RawQuery == "") {
			w.Header().Set("Cache-Control", "no-store")
			user, ok := auth(r)
			if !ok {
				w.Header().Set("WWW-Authenticate", `Basic realm="Kifu"`)
				w.Header().Set("X-Kifu-Mode", mode)
				http.Error(w, "Unauthorized", 401)
				return
			}
			id, allowed := s.MemberID(user)
			if !allowed {
				http.Error(w, "このワークスペースには参加できません", http.StatusForbidden)
				return
			}
			if s.ReadOnly(id) {
				// Check the matched route, including escaped URL paths and non-JSON handlers.
				_, pattern := mux.Handler(r)
				if !readerRoute(r.Method, pattern) {
					http.Error(w, "閲覧のみのユーザーは変更できません", http.StatusForbidden)
					return
				}
			}
			user.ID = id
			r = withUser(r, user)
			if host != "" && (r.URL.Path == "/api/chat" || r.URL.Path == "/api/voice" || r.URL.Path == "/api/voice/status" || r.URL.Path == "/api/demo/reset") {
				http.NotFound(w, r)
				return
			}
		}
		policy := "default-src 'self'; img-src 'self' blob: https://*:*/favicon.ico; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'"
		if s.Collaboration.Transport == "websocket" {
			policy += "; connect-src 'self' " + socketScheme(r) + "://" + r.Host
		}
		// The fingerprinted runtime is public code, with no member data.
		if host != "" && strings.HasPrefix(r.URL.Path, "/assets/ort-wasm-") && strings.HasSuffix(r.URL.Path, ".wasm") {
			w.Header().Set("Cache-Control", "private, max-age=31536000, immutable")
		}
		// Only the transcription worker loads external model files and runs WASM.
		if host != "" && strings.HasPrefix(r.URL.Path, "/assets/whisper-") && strings.HasSuffix(r.URL.Path, ".js") {
			policy = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' https://huggingface.co https://*.hf.co"
		}
		w.Header().Set("Content-Security-Policy", policy)
		mux.ServeHTTP(w, r)
	})
	return http.NewCrossOriginProtection().Handler(handler)
}

// Bind services only on application requests. Assets and live connections do
// not need to read member preferences or expand group membership.
//
//declscope:shared // Protected endpoints share the membership check.
func withMember(base app.Services, next serviceHandler) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		user, ok := currentUser(r)
		if !ok {
			next(base, w, r)
			return
		}
		s, err := base.ForMember(user.ID)
		if err != nil {
			http.Error(w, "メンバー情報を取得できません", http.StatusInternalServerError)
			return
		}
		next(s, w, r)
	}
}

// Read requests with a JSON body use POST too. Permit only queries and marking
// the caller's own notifications as read. Live editing uses a GET upgrade.
func readerRoute(method, pattern string) bool {
	if method == http.MethodGet || method == http.MethodHead {
		return pattern != "GET /api/collaboration/socket"
	}
	switch pattern {
	case "POST /api/calendars", "POST /api/calendar/holidays", "POST /api/recurrence/preview", "POST /api/work", "POST /api/activity", "POST /api/browse", "POST /api/comments",
		"POST /api/item-options", "POST /api/list", "POST /api/lookup",
		"POST /api/notifications", "POST /api/notifications/read", "POST /api/overview",
		"POST /api/parents", "POST /api/reload", "POST /api/reviews", "POST /api/scoped-views", "POST /api/search":
		return true
	}
	return false
}
