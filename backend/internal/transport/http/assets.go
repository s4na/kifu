package http

import (
	"bytes"
	"compress/gzip"
	"io/fs"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Only files with Vite's content hash can be reused across releases.
var fingerprint = regexp.MustCompile(`-[a-zA-Z0-9_-]{8}\.(m?js|css)$`)

//declscope:shared // Server setup wires the embedded asset handler.
func staticFiles(files fs.FS) http.Handler {
	plain := http.FileServerFS(files)
	// Bound the cache to the embedded files. Large optional bundles (voice,
	// diagrams) cost nothing until a client requests them.
	compressed := make(map[string]func() ([]byte, error))
	entries, _ := fs.ReadDir(files, "assets")
	for _, entry := range entries {
		if !entry.Type().IsRegular() || !fingerprint.MatchString(entry.Name()) {
			continue
		}
		name := "assets/" + entry.Name()
		compressed["/"+name] = sync.OnceValues(func() ([]byte, error) {
			data, err := fs.ReadFile(files, name)
			if err != nil {
				return nil, err
			}
			var buf bytes.Buffer
			z := gzip.NewWriter(&buf)
			_, _ = z.Write(data)
			_ = z.Close()
			return buf.Bytes(), nil
		})
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if load := compressed[r.URL.Path]; load != nil {
			w.Header().Set("Cache-Control", "private, max-age=31536000, immutable")
			w.Header().Add("Vary", "Accept-Encoding")
			if r.Header.Get("Range") == "" && acceptsGzip(r) {
				if data, err := load(); err == nil {
					w.Header().Set("Content-Encoding", "gzip")
					http.ServeContent(w, r, r.URL.Path, time.Time{}, bytes.NewReader(data))
					return
				}
			}
		}
		plain.ServeHTTP(w, r)
	})
}

//declscope:shared // Static and rendered responses negotiate compression consistently.
func acceptsGzip(r *http.Request) bool {
	for _, value := range r.Header.Values("Accept-Encoding") {
		for part := range strings.SplitSeq(value, ",") {
			coding, params, weighted := strings.Cut(part, ";")
			if !strings.EqualFold(strings.TrimSpace(coding), "gzip") {
				continue
			}
			if !weighted {
				return true
			}
			key, weight, _ := strings.Cut(params, "=")
			q, err := strconv.ParseFloat(strings.TrimSpace(weight), 64)
			return strings.EqualFold(strings.TrimSpace(key), "q") && err == nil && q > 0 && q <= 1
		}
	}
	return false
}
