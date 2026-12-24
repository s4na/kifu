package http

import (
	"bufio"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"sync"
	"time"
)

// Only the local launcher owns the Codex process. Serialize the single
// request/response pipe, including draining a cancelled request's reply.
//
//declscope:shared // Server setup wires the Codex voice endpoint.
func codexHandler(in io.Reader, out io.Writer) http.HandlerFunc {
	var busy sync.Mutex
	var cached string
	var expires time.Time
	reader := bufio.NewReader(in)
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Origin") != "http://"+r.Host {
			http.Error(w, "棋譜の画面から利用してください。", http.StatusForbidden)
			return
		}
		if !busy.TryLock() {
			http.Error(w, "別の音声入力かチャットを処理しています。しばらく待ってからもう一度お試しください。", 429)
			return
		}
		defer busy.Unlock()
		w.Header().Set("Cache-Control", "no-store")
		if r.URL.Path == "/api/chat" {
			chat(w, r, reader, out)
			return
		}

		status := r.URL.Path == "/api/voice/status"
		if !status && r.Header.Get("Content-Type") != "audio/pcm" {
			http.Error(w, "音声入力は棋譜の画面から利用してください。", 403)
			return
		}
		var prefix string
		switch r.URL.RawQuery {
		case "": // Dictation
		case "mode=command":
			prefix = "command:"
		default:
			http.Error(w, "音声入力のモードが不正です。", http.StatusBadRequest)
			return
		}
		payload := "status"
		if status {
			if r.URL.RawQuery != "" || r.ContentLength != 0 {
				http.Error(w, "Invalid status request", 400)
				return
			}
			if r.Header.Get("Cache-Control") != "no-cache" && time.Now().Before(expires) {
				w.Header().Set("Content-Type", "application/json")
				_, _ = io.WriteString(w, cached)
				return
			}
			expires = time.Time{}
		} else {
			pcm, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 24000*2*60))
			if err != nil || len(pcm) == 0 || len(pcm)%2 != 0 {
				http.Error(w, "音声を受け付けられませんでした。60秒以内で録音し直してください。", 400)
				return
			}
			payload = prefix + base64.StdEncoding.EncodeToString(pcm)
		}
		if _, err := fmt.Fprintln(out, payload); err != nil {
			http.Error(w, "音声入力が利用できません。", 503)
			return
		}
		result := make(chan string, 1)
		go func() { line, _ := reader.ReadString('\n'); result <- line }()
		select {
		case <-r.Context().Done():
			_, _ = fmt.Fprintln(out, "cancel")
			<-result
		case reply := <-result:
			if reply == "" {
				http.Error(w, "Mac で kifu を起動し直してください。", 503)
				return
			}
			var result struct {
				Ready bool
				Error string
			}
			if json.Unmarshal([]byte(reply), &result) != nil || result.Error != "" {
				expires = time.Time{}
			}
			if status && result.Ready {
				cached = reply
				expires = time.Now().Add(20 * time.Second)
			}
			w.Header().Set("Content-Type", "application/json")
			_, _ = io.WriteString(w, reply)
		}
	}
}
