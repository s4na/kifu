package http

import (
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
)

const maxImage = 10 << 20

var imageName = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(png|jpg|gif|webp)$`)

//nolint:gochecknoglobals // Read-only MIME type lookup for image uploads.
var extensions = map[string]string{"image/png": ".png", "image/jpeg": ".jpg", "image/gif": ".gif", "image/webp": ".webp"}

//declscope:shared // The main mux delegates image handling to a separate file.
func imageRoutes(mux *http.ServeMux, dir string) {
	const path = "/api/images/issues/"
	mux.HandleFunc("POST /api/images/issues", func(w http.ResponseWriter, r *http.Request) {
		kind := r.Header.Get("Content-Type")
		ext := extensions[kind]
		if ext == "" {
			http.Error(w, "PNG・JPEG・GIF・WebP の画像を選んでください。", 415)
			return
		}
		data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxImage))
		if err != nil {
			http.Error(w, "画像は 1 枚 10 MiB までです。", 413)
			return
		}
		if http.DetectContentType(data) != kind {
			http.Error(w, "画像の形式を確認してください。", 400)
			return
		}
		name, err := writeImage(dir, ext, data)
		if err != nil {
			http.Error(w, "画像を保存できませんでした。", 500)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusCreated)
		_ = json.NewEncoder(w).Encode(map[string]string{"url": path + name})
	})
	mux.HandleFunc("GET "+path+"{name}", func(w http.ResponseWriter, r *http.Request) {
		name := r.PathValue("name")
		if !imageName.MatchString(name) {
			http.NotFound(w, r)
			return
		}
		f, err := os.OpenInRoot(dir, name)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		defer f.Close()
		info, err := f.Stat()
		if err != nil || !info.Mode().IsRegular() {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
		http.ServeContent(w, r, name, info.ModTime(), f)
	})
}

func writeImage(dir, ext string, data []byte) (string, error) {
	if err := os.MkdirAll(dir, 0700); err != nil {
		return "", err
	}
	for {
		var id [16]byte
		rand.Read(id[:])
		id[6] = (id[6] & 0x0f) | 0x40
		id[8] = (id[8] & 0x3f) | 0x80
		name := fmt.Sprintf("%x-%x-%x-%x-%x%s", id[:4], id[4:6], id[6:8], id[8:10], id[10:], ext)
		path := filepath.Join(dir, name)
		f, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		if errors.Is(err, os.ErrExist) {
			continue
		}
		if err != nil {
			return "", err
		}
		_, err = f.Write(data)
		err = errors.Join(err, f.Close())
		if err != nil {
			_ = os.Remove(path)
			return "", err
		}
		return name, nil
	}
}
