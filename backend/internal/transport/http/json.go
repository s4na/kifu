package http

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"reflect"

	"github.com/s4na/kifu/internal/app"
	"github.com/s4na/kifu/internal/domain/item"
	"github.com/s4na/kifu/internal/domain/review"
	"github.com/s4na/kifu/internal/domain/sprint"
)

type Config = app.Config

type JSONRoute struct {
	Method, Path  string
	Input, Output reflect.Type
	Handler       http.HandlerFunc
}

// JSONRoutes supplies the same methods, paths and types to ServeMux and cmd/openapi.
func JSONRoutes(s app.Services, config Config) []JSONRoute {
	return []JSONRoute{
		{
			Method: http.MethodGet, Path: "/api/config", Output: reflect.TypeFor[Config](),
			Handler: func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				json.NewEncoder(w).Encode(config)
			},
		},
		{
			Method: http.MethodGet, Path: "/api/sprints", Output: reflect.TypeFor[sprint.SprintSettings](),
			Handler: func(w http.ResponseWriter, r *http.Request) {
				v, err := s.Sprints.Load()
				if err != nil {
					http.Error(w, "スプリント設定を取得できませんでした", http.StatusInternalServerError)
					return
				}
				w.Header().Set("Content-Type", "application/json")
				json.NewEncoder(w).Encode(v)
			},
		},
		post("/api/sprints", s.Sprints.Save),
		post("/api/search", s.Search.Find),
		post("/api/undo", s.Activity.Undo),
		post("/api/activity", s.Activity.List),
		post("/api/reviews", s.Reviews.List),
		{
			Method: http.MethodGet, Path: "/api/reviews/counts", Output: reflect.TypeFor[[]review.PendingCount](),
			Handler: func(w http.ResponseWriter, r *http.Request) {
				counts, err := s.Reviews.Counts()
				if err != nil {
					http.Error(w, "未確認の件数を取得できませんでした", http.StatusInternalServerError)
					return
				}
				w.Header().Set("Content-Type", "application/json")
				json.NewEncoder(w).Encode(counts)
			},
		},
		post("/api/review", s.Reviews.Create),
		post("/api/review/answer", s.Reviews.Answer),
		post("/api/comments", s.Comments.List),
		post("/api/comment", s.Comments.Add),
		postContext("/api/parents", s.Items.Parents),
		postContext("/api/item-options", s.Items.Options),
		post("/api/list", s.Items.List),
		post("/api/overview", s.Items.Overview),
		postContext("/api/browse", s.Items.Browse),
		postContext("/api/lookup", s.Items.Lookup),
		post("/api/update", s.Items.Update),
		post("/api/save", s.Items.Save),
		post("/api/archive", s.Items.Archive),
		post("/api/move", s.Board.Move),
		post("/api/check", s.Board.CheckTodo),
	}
}

func postContext[I, O any](path string, fn func(context.Context, I) (O, error)) JSONRoute {
	return JSONRoute{Method: http.MethodPost, Path: path, Handler: contextEndpoint(fn), Input: reflect.TypeFor[I](), Output: reflect.TypeFor[O]()}
}

func post[I, O any](path string, fn func(I) (O, error)) JSONRoute {
	return JSONRoute{
		Method: http.MethodPost, Path: path, Handler: endpoint(fn),
		Input: reflect.TypeFor[I](), Output: reflect.TypeFor[O](),
	}
}

func endpoint[I, O any](fn func(I) (O, error)) http.HandlerFunc {
	return contextEndpoint(func(_ context.Context, in I) (O, error) { return fn(in) })
}

func contextEndpoint[I, O any](fn func(context.Context, I) (O, error)) http.HandlerFunc {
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
		out, err := fn(r.Context(), in)
		if err != nil {
			status := http.StatusBadRequest
			if errors.Is(err, item.ErrConflict) || errors.Is(err, review.ErrAnswered) {
				status = http.StatusConflict
			}
			http.Error(w, err.Error(), status)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(out)
	}
}
