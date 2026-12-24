package http

import (
	"bytes"
	"context"
	"encoding/base64"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/synctest"
)

const conversation = `{"messages":[{"role":"user","text":"比較"},{"role":"assistant","text":"A / B"},{"role":"user","text":"B"}]}`

func chatRequest(body string) *http.Request {
	r := httptest.NewRequest("POST", "http://localhost/api/chat", strings.NewReader(body))
	r.Header.Set("Origin", "http://localhost")
	r.Header.Set("Content-Type", "application/json")
	return r
}

func TestChatRequest(t *testing.T) {
	const response = "{\"delta\":\"候補\"}\n{\"done\":true}\n"
	var out bytes.Buffer
	handle := codexHandler(strings.NewReader(response), &out)
	for _, body := range []string{
		`{"messages":[]}`, conversation + "{}", strings.Repeat(" ", 256<<10) + conversation,
		`{"messages":[{"role":"user","text":" "}]}`,
		`{"messages":[{"role":"user","text":"a"},{"role":"assistant","text":"b"}]}`,
		strings.Replace(conversation, "assistant", "user", 1),
		`{"messages":[` + strings.Repeat(`{"role":"user","text":"a"},{"role":"assistant","text":"b"},`, 11) + `{"role":"user","text":"c"}]}`,
	} {
		w := httptest.NewRecorder()
		handle(w, chatRequest(body))
		if w.Code != 400 || out.Len() != 0 {
			t.Fatal(w.Code, out.Len())
		}
	}
	other := chatRequest(conversation)
	other.Header.Set("Origin", "http://other")
	w := httptest.NewRecorder()
	handle(w, other)
	if w.Code != 403 || out.Len() != 0 {
		t.Fatal(w.Code, out.Len())
	}
	w = httptest.NewRecorder()
	handle(w, chatRequest(conversation))
	if w.Code != 200 || w.Body.String() != response || out.String() != "chat:"+base64.StdEncoding.EncodeToString([]byte(conversation))+"\n" {
		t.Fatal(w.Code, w.Body.String(), out.String())
	}
}

func TestChatCancellationDrainsBeforeVoice(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		in, replies := io.Pipe()
		defer replies.Close()
		var out bytes.Buffer
		handle := codexHandler(in, &out)
		ctx, cancel := context.WithCancel(t.Context())
		defer cancel()
		w := httptest.NewRecorder()
		go handle(w, chatRequest(conversation).WithContext(ctx))
		const first = "{\"delta\":\"選択肢\"}\n"
		_, _ = io.WriteString(replies, first)
		synctest.Wait()
		if !w.Flushed || w.Body.String() != first {
			t.Fatal("first choice was not sent before completion")
		}
		cancel()
		synctest.Wait()
		status := func() *httptest.ResponseRecorder {
			r := httptest.NewRequest("POST", "http://localhost/api/voice/status", nil)
			r.Header.Set("Origin", "http://localhost")
			rec := httptest.NewRecorder()
			handle(rec, r)
			return rec
		}
		if !strings.HasSuffix(out.String(), "cancel\n") || status().Code != 429 {
			t.Fatal("cancel should retain the shared pipe until the last event")
		}
		const ready = "{\"ready\":true}\n"
		_, _ = io.WriteString(replies, first+"{\"error\":\"中止\"}\n"+ready)
		synctest.Wait()
		if got := status(); got.Code != 200 || got.Body.String() != ready || w.Body.String() != first {
			t.Fatal(got.Code, got.Body.String(), w.Body.String())
		}
	})
}
