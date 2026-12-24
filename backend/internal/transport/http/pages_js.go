package http

import (
	"net/http"
	"testing/fstest"

	"github.com/s4na/kifu/internal/app"
)

// Only expose the document and JSON routes. The browser has no server
// filesystem, reload process, microphone helper or collaboration service.
func BrowserHandler(s app.Services) http.Handler {
	mux := http.NewServeMux()
	pageRoutes(mux, fstest.MapFS{"index.html": {Data: []byte(`<div id="app"></div>`)}}, s)
	for _, route := range JSONRoutes() {
		mux.HandleFunc(route.Method+" "+route.Path, withMember(s, route.handler))
	}
	return mux
}
