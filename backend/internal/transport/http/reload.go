package http

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"os/signal"
	"sync"
	"syscall"
	"time"
)

// Editing tabs renew a short lease. A closed tab cannot block updates forever.
//
//declscope:shared // Routing wires the reload endpoint implemented separately.
func reloadHandler(generation string, version func(context.Context) string) http.HandlerFunc {
	var mu sync.Mutex
	var until time.Time
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		data := r.URL.Query().Has("data")
		if generation == "" && !data {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		if r.Method == "POST" && r.Header.Get("Origin") != "http://"+r.Host {
			http.Error(w, "invalid origin", 403)
			return
		}
		mu.Lock()
		if r.Method == "POST" {
			until = time.Now().Add(6 * time.Second)
		}
		busy := time.Now().Before(until)
		mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		state := map[string]any{"generation": generation, "busy": busy}
		if data {
			state["dataVersion"] = version(r.Context())
		}
		_ = json.NewEncoder(w).Encode(state)
	}
}

// Let writes and pending dictation finish before releasing SQLite.
//
//declscope:shared // Server startup delegates graceful shutdown to the serving loop.
func serve(server *http.Server) error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	result := make(chan error, 1)
	go func() { result <- server.ListenAndServe() }()
	select {
	case err := <-result:
		return err
	case <-ctx.Done():
		deadline, cancel := context.WithTimeout(context.Background(), 60*time.Second)
		defer cancel()
		if err := server.Shutdown(deadline); err != nil {
			return err
		}
		if err := <-result; !errors.Is(err, http.ErrServerClosed) {
			return err
		}
		return nil
	}
}
