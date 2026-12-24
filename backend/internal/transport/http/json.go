package http

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"reflect"

	"github.com/s4na/kifu/internal/activity"
	"github.com/s4na/kifu/internal/app"
	"github.com/s4na/kifu/internal/calendar"
	"github.com/s4na/kifu/internal/comment"
	"github.com/s4na/kifu/internal/directory"
	"github.com/s4na/kifu/internal/item"
	"github.com/s4na/kifu/internal/notification"
	"github.com/s4na/kifu/internal/review"
	"github.com/s4na/kifu/internal/search"
	"github.com/s4na/kifu/internal/sprint"
	"github.com/s4na/kifu/internal/view"
)

//declscope:shared // Route registration shares the service callback type.
type serviceHandler func(app.Services, http.ResponseWriter, *http.Request)

type JSONRoute struct {
	Method, Path  string
	Input, Output reflect.Type
	//declscope:shared // Routes use a common JSON handler adapter.
	handler serviceHandler
}

// JSONRoutes supplies the same methods, paths and types to ServeMux and cmd/openapi.
func JSONRoutes() []JSONRoute {
	calendars := func(s app.Services) calendar.Service { return s.Calendars }
	sprints := func(s app.Services) sprint.Service { return s.Sprints }
	searches := func(s app.Services) search.Service { return s.Search }
	activities := func(s app.Services) activity.Service { return s.Activity }
	reviews := func(s app.Services) review.Service { return s.Reviews }
	items := func(s app.Services) item.Service { return s.Items }
	comments := func(s app.Services) comment.Service { return s.Comments }
	scopedViews := func(s app.Services) view.ScopedService { return s.ScopedViews }
	people := func(s app.Services) directory.Service { return s.People }
	notifications := func(s app.Services) notification.Service { return s.Notifications }
	return []JSONRoute{
		{
			Method: http.MethodGet, Path: "/api/config", Output: reflect.TypeFor[app.Config](),
			handler: func(s app.Services, w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				_ = json.NewEncoder(w).Encode(s.Config)
			},
		},
		{
			Method: http.MethodGet, Path: "/api/sprints", Output: reflect.TypeFor[sprint.SprintSettings](),
			handler: func(s app.Services, w http.ResponseWriter, r *http.Request) {
				v, err := s.Sprints.Load()
				if err != nil {
					http.Error(w, "スプリント設定を取得できませんでした", http.StatusInternalServerError)
					return
				}
				w.Header().Set("Content-Type", "application/json")
				_ = json.NewEncoder(w).Encode(v)
			},
		},
		post("/api/calendars", calendars, calendar.Service.ListCalendars),
		post("/api/calendar/holidays", calendars, calendar.Service.JapaneseHolidays),
		post("/api/calendar/save", calendars, calendar.Service.SaveCalendar),
		post("/api/recurrence/preview", calendars, calendar.Service.PreviewRecurrence),
		post("/api/sprints", sprints, sprint.Service.Save),
		post("/api/nickname", people, directory.Service.Rename),
		post("/api/group", people, directory.Service.Save),
		post("/api/notifications", notifications, notification.Service.List),
		post("/api/notifications/read", notifications, notification.Service.Read),
		post("/api/scoped-views", scopedViews, view.ScopedService.ListScopedViews),
		post("/api/scoped-view/save", scopedViews, view.ScopedService.SaveScopedView),
		post("/api/scoped-view/delete", scopedViews, view.ScopedService.DeleteScopedView),
		post("/api/search", searches, search.Service.Find),
		post("/api/undo", items, item.Service.Undo),
		post("/api/activity", activities, activity.Service.List),
		post("/api/reviews", reviews, review.Service.List),
		{
			Method: http.MethodGet, Path: "/api/reviews/counts", Output: reflect.TypeFor[[]review.PendingCount](),
			handler: func(s app.Services, w http.ResponseWriter, r *http.Request) {
				counts, err := s.Reviews.Counts()
				if err != nil {
					http.Error(w, "未確認の件数を取得できませんでした", http.StatusInternalServerError)
					return
				}
				w.Header().Set("Content-Type", "application/json")
				_ = json.NewEncoder(w).Encode(counts)
			},
		},
		post("/api/review", reviews, review.Service.Create),
		post("/api/review/answer", reviews, review.Service.Answer),
		post("/api/comments", comments, comment.Service.List),
		post("/api/comment", comments, comment.Service.Add),
		postContext("/api/parents", items, item.Service.Parents),
		postContext("/api/item-options", items, item.Service.Options),
		post("/api/list", items, item.Service.List),
		post("/api/overview", items, item.Service.Overview),
		postContext("/api/browse", items, item.Service.Browse),
		postContext("/api/lookup", items, item.Service.Lookup),
		post("/api/update", items, item.Service.Update),
		post("/api/save", items, item.Service.Save),
		post("/api/work", items, item.Service.Work),
		post("/api/work/save", items, item.Service.SaveWork),
		post("/api/work/delete", items, item.Service.DeleteWork),
		post("/api/archive", items, item.Service.Archive),
		post("/api/reorder", items, item.Service.Reorder),
		post("/api/move", items, item.Service.Move),
		post("/api/check", items, item.Service.CheckTodo),
		post("/api/todos/extract", items, item.Service.ExtractTodos),
	}
}

func postContext[S, I, O any](path string, selectService func(app.Services) S, fn func(S, context.Context, I) (O, error)) JSONRoute {
	return JSONRoute{Method: http.MethodPost, Path: path, Input: reflect.TypeFor[I](), Output: reflect.TypeFor[O](), handler: func(s app.Services, w http.ResponseWriter, r *http.Request) {
		contextEndpoint(func(ctx context.Context, in I) (O, error) { return fn(selectService(s), ctx, in) })(w, r)
	}}
}

func post[S, I, O any](path string, selectService func(app.Services) S, fn func(S, I) (O, error)) JSONRoute {
	return postContext(path, selectService, func(service S, _ context.Context, in I) (O, error) { return fn(service, in) })
}

//declscope:shared // Service routes share JSON request and response handling.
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
		_ = json.NewEncoder(w).Encode(out)
	}
}
