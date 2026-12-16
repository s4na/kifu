package http

import (
	"bytes"
	"encoding/json"
	"image"
	"image/png"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestParallelImageUploads(t *testing.T) {
	mux := http.NewServeMux()
	imageRoutes(mux, t.TempDir())
	var data bytes.Buffer
	if err := png.Encode(&data, image.NewRGBA(image.Rect(0, 0, 2, 2))); err != nil {
		t.Fatal(err)
	}
	upload := func(kind string, b []byte) *httptest.ResponseRecorder {
		req := httptest.NewRequest("POST", "/api/images/issues", bytes.NewReader(b))
		req.Header.Set("Content-Type", kind)
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, req)
		return w
	}
	for _, tc := range []struct {
		kind   string
		b      []byte
		status int
	}{{"image/svg+xml", []byte("<svg/>"), 415}, {"image/png", []byte("text"), 400}, {"image/png", make([]byte, maxImage+1), 413}} {
		if w := upload(tc.kind, tc.b); w.Code != tc.status {
			t.Fatal(w.Code)
		}
	}
	const count = 24
	results := make(chan *httptest.ResponseRecorder, count)
	for range count {
		go func() { results <- upload("image/png", data.Bytes()) }()
	}
	seen := map[string]bool{}
	for range count {
		w := <-results
		var v struct {
			URL string `json:"url"`
		}
		if w.Code != 201 || json.Unmarshal(w.Body.Bytes(), &v) != nil || seen[v.URL] || !imageName.MatchString(strings.TrimPrefix(v.URL, "/api/images/issues/")) {
			t.Fatal(w.Code, v.URL)
		}
		seen[v.URL] = true
		got := httptest.NewRecorder()
		mux.ServeHTTP(got, httptest.NewRequest("GET", v.URL, nil))
		if got.Code != 200 || got.Header().Get("Content-Type") != "image/png" || !bytes.Equal(got.Body.Bytes(), data.Bytes()) {
			t.Fatal(got.Code)
		}
	}
}
