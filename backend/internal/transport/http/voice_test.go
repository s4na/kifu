package http

import (
	"bytes"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestVoicePipe(t *testing.T) {
	for _, tc := range []struct {
		origin, kind, pcm string
		code              int
	}{
		{"http://localhost", "audio/pcm", "ab", 200},
		{"http://other", "audio/pcm", "ab", 403},
		{"http://localhost", "application/json", "{}", 403},
		{"http://localhost", "audio/pcm", "x", 400},
		{"http://localhost", "audio/pcm", strings.Repeat("x", 2880002), 400},
	} {
		var out bytes.Buffer
		req := httptest.NewRequest("POST", "http://localhost/api/voice", strings.NewReader(tc.pcm))
		req.Header.Set("Content-Type", tc.kind)
		req.Header.Set("Origin", tc.origin)
		w := httptest.NewRecorder()
		codexHandler(strings.NewReader("{\"text\":\"ok\"}\n"), &out)(w, req)
		if w.Code != tc.code || (tc.code != 200 && out.Len() != 0) || (tc.code == 200 && (out.String() != "YWI=\n" || w.Body.String() != "{\"text\":\"ok\"}\n")) {
			t.Fatal(w.Code, out.Len())
		}
	}
}

func TestVoiceCommandMode(t *testing.T) {
	for _, tc := range []struct {
		query string
		code  int
		line  string
	}{
		{"mode=command", 200, "command:YWI=\n"},
		{"mode=command&mode=command", 400, ""},
		{"mode=other", 400, ""},
	} {
		var out bytes.Buffer
		req := httptest.NewRequest("POST", "http://localhost/api/voice?"+tc.query, strings.NewReader("ab"))
		req.Header.Set("Content-Type", "audio/pcm")
		req.Header.Set("Origin", "http://localhost")
		w := httptest.NewRecorder()
		codexHandler(strings.NewReader("{\"text\":\"ok\",\"call\":null}\n"), &out)(w, req)
		if w.Code != tc.code || out.String() != tc.line {
			t.Errorf("%s: status %d, command %q", tc.query, w.Code, out.String())
		}
	}
}

func TestStatusChecksOnceWithoutRecording(t *testing.T) {
	var out bytes.Buffer
	handler := codexHandler(strings.NewReader("{\"ready\":true}\n"), &out)
	for _, origin := range []string{"http://localhost", "http://other", "http://localhost"} {
		req := httptest.NewRequest("POST", "http://localhost/api/voice/status", nil)
		req.Header.Set("Origin", origin)
		w := httptest.NewRecorder()
		handler(w, req)
		if origin == "http://other" {
			if w.Code != 403 {
				t.Fatal(w.Code)
			}
		} else if w.Code != 200 || w.Body.String() != "{\"ready\":true}\n" {
			t.Fatal(w.Code)
		}
	}
	if out.String() != "status\n" {
		t.Fatal(out.String())
	}
}

func TestManualVoiceCheckBypassesAndInvalidatesCachedStatus(t *testing.T) {
	var out bytes.Buffer
	handler := codexHandler(strings.NewReader("{\"ready\":true}\n{\"ready\":false}\n{\"ready\":false}\n"), &out)
	for i, want := range []string{"true", "false", "false"} {
		req := httptest.NewRequest("POST", "http://localhost/api/voice/status", nil)
		req.Header.Set("Origin", "http://localhost")
		if i == 1 {
			req.Header.Set("Cache-Control", "no-cache")
		}
		w := httptest.NewRecorder()
		handler(w, req)
		if w.Code != 200 || w.Body.String() != "{\"ready\":"+want+"}\n" {
			t.Fatal(i, w.Code, w.Body.String())
		}
	}
	if out.String() != strings.Repeat("status\n", 3) {
		t.Fatal(out.String())
	}
}
