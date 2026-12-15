package http

import (
	"encoding/json"
	"errors"
	"net/http"

	"github.com/s4na/kifu/internal/domain/item"
)

func endpoint[I, O any](fn func(I) (O, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Content-Type") != "application/json" {
			http.Error(w, "JSON required", 415)
			return
		}
		var in I
		decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20))
		decoder.DisallowUnknownFields()
		if err := decoder.Decode(&in); err != nil {
			http.Error(w, err.Error(), 400)
			return
		}
		out, err := fn(in)
		if err != nil {
			status := http.StatusBadRequest
			if errors.Is(err, item.ErrConflict) {
				status = http.StatusConflict
			}
			http.Error(w, err.Error(), status)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(out)
	}
}
