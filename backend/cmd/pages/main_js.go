package main

import (
	"fmt"
	"net/http/httptest"
	"strings"
	"syscall/js"

	"github.com/s4na/kifu/internal/app"
	"github.com/s4na/kifu/internal/persistence/sqlite"
	web "github.com/s4na/kifu/internal/transport/http"
)

func main() {
	js.Global().Set("kifuRequest", js.FuncOf(request))
	select {}
}

func request(_ js.Value, args []js.Value) (result any) {
	defer func() {
		if v := recover(); v != nil {
			result = map[string]any{"error": fmt.Sprint(v)}
		}
	}()
	db, err := sqlite.Open(":memory:")
	if err != nil {
		return map[string]any{"error": err.Error()}
	}
	defer db.Close()
	s := app.New(db)
	if err = s.Configure("demo", nil); err != nil {
		return map[string]any{"error": err.Error()}
	}
	if args[3].Bool() {
		if err = s.StartBrowserDemo(); err != nil {
			return map[string]any{"error": err.Error()}
		}
	}
	r := httptest.NewRequest(args[0].String(), args[1].String(), strings.NewReader(args[2].String()))
	r.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	web.BrowserHandler(s).ServeHTTP(w, r)
	return map[string]any{"status": w.Code, "body": w.Body.String(), "redirect": w.Header().Get("Location")}
}
