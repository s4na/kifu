package http

import (
	"bufio"
	"encoding/base64"
	"fmt"
	"io"
	"net/http"
	"sync"
)

// Only the local launcher owns the Codex process. Serialize the single
// request/response pipe, including draining a cancelled request's reply.
func voiceHandler(in io.Reader, out io.Writer) http.HandlerFunc {
	var busy sync.Mutex
	reader := bufio.NewReader(in)
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Content-Type") != "audio/pcm" || r.Header.Get("Origin") != "http://"+r.Host {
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
		if !busy.TryLock() {
			http.Error(w, "別の音声を処理しています。しばらく待ってからもう一度お試しください。", 429)
			return
		}
		defer busy.Unlock()
		pcm, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 24000*2*60))
		if err != nil || len(pcm) == 0 || len(pcm)%2 != 0 {
			http.Error(w, "音声を受け付けられませんでした。60秒以内で録音し直してください。", 400)
			return
		}
		if _, err = fmt.Fprintln(out, prefix+base64.StdEncoding.EncodeToString(pcm)); err != nil {
			http.Error(w, "音声入力が利用できません。", 503)
			return
		}
		result := make(chan string, 1)
		go func() { line, _ := reader.ReadString('\n'); result <- line }()
		select {
		case <-r.Context().Done():
			fmt.Fprintln(out, "cancel")
			<-result
		case reply := <-result:
			if reply == "" {
				http.Error(w, "Mac で kifu を起動し直してください。", 503)
				return
			}
			w.Header().Set("Cache-Control", "no-store")
			w.Header().Set("Content-Type", "application/json")
			io.WriteString(w, reply)
		}
	}
}
