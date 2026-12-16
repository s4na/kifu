package http

import (
	"io/fs"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"time"

	"github.com/s4na/kifu/internal/app"
)

func Run(s app.Services, files fs.FS, mode, port, dataDir string) error {
	handler := routes(s, files, mode, port, dataDir)
	log.Printf("棋譜 (%s) http://127.0.0.1:%s", mode, port)
	server := http.Server{Addr: ":" + port, Handler: handler, ReadHeaderTimeout: 5 * time.Second}
	return serve(&server)
}

func routes(s app.Services, files fs.FS, mode, port, dataDir string) http.Handler {
	mux := http.NewServeMux()
	pageRoutes(mux, files, s)
	imageRoutes(mux, filepath.Join(dataDir, "images", "issues"))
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
	for _, route := range JSONRoutes() {
		mux.HandleFunc(route.Method+" "+route.Path, withMember(s, route.Handler))
	}
	if mode == "demo" {
		mux.HandleFunc("POST /api/demo/reset", endpoint(func(struct{}) (struct{}, error) {
			return struct{}{}, s.ResetDemo()
		}))
	}
	var voice http.HandlerFunc
	if os.Getenv("KIFU_VOICE") == "stdio" {
		voice = voiceHandler(os.Stdin, os.Stdout)
	} else {
		voice = func(w http.ResponseWriter, r *http.Request) {
			http.Error(w, "音声入力には Mac の Command Line Tools が必要です。", 503)
		}
	}
	mux.HandleFunc("POST /api/voice", voice)
	mux.HandleFunc("POST /api/voice/status", voice)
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
		if auth != nil && !(local && r.Method == http.MethodGet && r.URL.Path == "/api/reload") {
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
			user.ID = id
			r = withUser(r, user)
			if host != "" && (r.URL.Path == "/api/voice" || r.URL.Path == "/api/voice/status" || r.URL.Path == "/api/demo/reset") {
				http.NotFound(w, r)
				return
			}
		}
		policy := "default-src 'self'; img-src 'self' blob: https://*:*/favicon.ico; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'"
		if s.Collaboration.Transport == "websocket" {
			policy += "; connect-src 'self' " + socketScheme(r) + "://" + r.Host
		}
		w.Header().Set("Content-Security-Policy", policy)
		mux.ServeHTTP(w, r)
	})
	return http.NewCrossOriginProtection().Handler(handler)
}

// Bind services only on application requests. Assets and live connections do
// not need to read member preferences or expand group membership.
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
