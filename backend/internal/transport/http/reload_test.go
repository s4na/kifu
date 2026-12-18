package http

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func TestReloadLease(t *testing.T) {
	handler := reloadHandler("release-a", nil)
	for _, tc := range []struct {
		method, origin string
		code           int
		body           string
	}{
		{"GET", "", 200, `"busy":false`},
		{"POST", "http://other", 403, "invalid origin"},
		{"GET", "", 200, `"busy":false`},
		{"POST", "http://localhost", 200, `"generation":"release-a"`},
		{"GET", "", 200, `"busy":true`},
	} {
		r := httptest.NewRequest(tc.method, "http://localhost/api/reload", nil)
		r.Header.Set("Origin", tc.origin)
		w := httptest.NewRecorder()
		handler(w, r)
		if w.Code != tc.code || !strings.Contains(w.Body.String(), tc.body) || w.Header().Get("Cache-Control") != "no-store" {
			t.Fatal(w.Code, w.Body.String())
		}
	}
	w := httptest.NewRecorder()
	reloadHandler("", nil)(w, httptest.NewRequest("GET", "/api/reload", nil))
	if w.Code != 204 {
		t.Fatal(w.Code)
	}
}
