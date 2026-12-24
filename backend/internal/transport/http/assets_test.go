package http

import (
	"compress/gzip"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/s4na/kifu/internal/app"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

func TestPageAndAssetDelivery(t *testing.T) {
	db, err := sqlite.Open(filepath.Join(t.TempDir(), "assets.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	s := app.New(db)
	files := fstest.MapFS{
		"index.html":              {Data: []byte(`<div id="app"></div>`)},
		"assets/app-G3a_m9-N.js":  {Data: []byte("alert(1)")},
		"assets/app-h3iTb4DP.css": {Data: []byte("body{}")},
		"assets/app.js":           {Data: []byte("alert(2)")},
	}
	handler := routes(s, files, "test", "7412", t.TempDir())
	get := func(path, encoding, byteRange string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodGet, "http://localhost:7412"+path, nil)
		req.Header.Set("Accept-Encoding", encoding)
		if byteRange != "" {
			req.Header.Set("Range", byteRange)
		}
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, req)
		return w
	}
	const js = "/assets/app-G3a_m9-N.js"
	const immutable = "private, max-age=31536000, immutable"
	for _, path := range []string{"/", js, "/assets/app-h3iTb4DP.css"} {
		cache := immutable
		if path == "/" {
			cache = "no-store"
		}
		plain := get(path, "br, gzip;q=0", "")
		compressed := get(path, "br, GZip;q=0.8", "")
		for _, w := range []*httptest.ResponseRecorder{plain, compressed} {
			if w.Code != 200 || w.Header().Get("Vary") != "Accept-Encoding" || w.Header().Get("Cache-Control") != cache {
				t.Fatalf("%s: %d, %v", path, w.Code, w.Header())
			}
		}
		if plain.Header().Get("Content-Encoding") != "" || compressed.Header().Get("Content-Encoding") != "gzip" || plain.Header().Get("Content-Type") != compressed.Header().Get("Content-Type") {
			t.Fatalf("%s: plain %v, compressed %v", path, plain.Header(), compressed.Header())
		}
		reader, err := gzip.NewReader(compressed.Body)
		if err != nil {
			t.Fatal(err)
		}
		body, err := io.ReadAll(reader)
		_ = reader.Close()
		if err != nil || string(body) != plain.Body.String() {
			t.Fatalf("%s: decoded response differs from original: %v", path, err)
		}
	}
	if w := get(js, "gzip", "bytes=1-3"); w.Code != 206 || w.Body.String() != "ler" || w.Header().Get("Content-Encoding") != "" {
		t.Fatalf("range: %d, %v", w.Code, w.Header())
	}
	for path, status := range map[string]int{"/assets/app.js": 200, "/assets/missing-abcdefgh.js": 404} {
		if w := get(path, "gzip", ""); w.Code != status || strings.Contains(w.Header().Get("Cache-Control"), "immutable") {
			t.Fatalf("%s: %d, %v", path, w.Code, w.Header())
		}
	}
	if err := s.Configure("test", []byte("auth: {password: true}")); err != nil {
		t.Fatal(err)
	}
	handler = routes(s, files, "test", "7412", t.TempDir())
	if w := get(js, "gzip", ""); w.Code != 401 || w.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("unauthorized: %d, %v", w.Code, w.Header())
	}
}
