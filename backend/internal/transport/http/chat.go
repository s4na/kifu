package http

import (
	"bufio"
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"unicode/utf8"
)

func validChat(body []byte) bool {
	var request struct {
		Messages []struct {
			Role string `json:"role"`
			Text string `json:"text"`
		} `json:"messages"`
	}
	dec := json.NewDecoder(bytes.NewReader(body))
	dec.DisallowUnknownFields()
	if !utf8.Valid(body) || dec.Decode(&request) != nil || dec.Decode(new(any)) != io.EOF {
		return false
	}
	if n := len(request.Messages); n > 21 || n%2 == 0 {
		return false
	}
	for i, m := range request.Messages {
		want := "user"
		if i%2 == 1 {
			want = "assistant"
		}
		if m.Role != want || strings.TrimSpace(m.Text) == "" {
			return false
		}
	}
	return true
}

//declscope:shared // The router wires the chat streaming endpoint.
func chat(w http.ResponseWriter, r *http.Request, in *bufio.Reader, out io.Writer) {
	if r.Header.Get("Content-Type") != "application/json" || r.URL.RawQuery != "" {
		http.Error(w, "チャットの送信形式が不正です。", http.StatusBadRequest)
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 256<<10))
	if err != nil || !validChat(body) {
		http.Error(w, "会話を短くして送信し直してください。", http.StatusBadRequest)
		return
	}
	if _, err := fmt.Fprintln(out, "chat:"+base64.StdEncoding.EncodeToString(body)); err != nil {
		http.Error(w, "チャットを利用できません。", http.StatusServiceUnavailable)
		return
	}

	replies := make(chan []byte)
	go func() {
		defer close(replies)
		for {
			line, err := in.ReadBytes('\n')
			var event struct {
				Done  bool
				Error string
			}
			if err != nil || json.Unmarshal(line, &event) != nil {
				replies <- []byte("{\"error\":\"Mac で kifu を起動し直してください。\"}\n")
				return
			}
			replies <- line
			if event.Done || event.Error != "" {
				return
			}
		}
	}()

	w.Header().Set("Content-Type", "application/x-ndjson")
	controller := http.NewResponseController(w)
	for {
		select {
		case <-r.Context().Done():
		case line, ok := <-replies:
			if !ok {
				return
			}
			if _, err := w.Write(line); err == nil && controller.Flush() == nil {
				continue
			}
		}
		// Consume the final event before another call can use the same pipe.
		_, _ = fmt.Fprintln(out, "cancel")
		for range replies {
		}
		return
	}
}
