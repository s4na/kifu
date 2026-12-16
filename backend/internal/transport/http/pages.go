package http

import (
	"bytes"
	"html/template"
	"io/fs"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"github.com/s4na/kifu/internal/app"
	"github.com/s4na/kifu/internal/domain/item"
	"github.com/s4na/kifu/internal/domain/review"
	"github.com/s4na/kifu/internal/domain/view"
)

// A document is selected by Go on every navigation. Solid enhances the delivered page.
type document struct {
	Title    string                `json:"title"`
	Screen   string                `json:"screen"`
	Config   app.Config            `json:"config"`
	Items    []item.Item           `json:"items"`
	Issues   []int64               `json:"issues"`
	Pending  []review.PendingCount `json:"pending"`
	Base     section               `json:"base"`
	Current  section               `json:"current"`
	ViewID   int64                 `json:"viewId,omitempty"`
	Editor   *item.Item            `json:"editor,omitempty"`
	ReviewID int64                 `json:"reviewId,omitempty"`
}
type section struct {
	Title      string `json:"title"`
	Query      string `json:"query"`
	Mode       string `json:"mode"`
	Initiative int64  `json:"initiativeId,omitempty"`
}

func (p *document) find(kind, id string) *item.Item {
	for i := range p.Items {
		row := &p.Items[i]
		if row.Kind == kind && strconv.FormatInt(row.ID, 10) == id {
			return row
		}
	}
	return nil
}

func (p *document) listing(u *url.URL) bool {
	parts := strings.Split(strings.TrimPrefix(u.Path, "/"), "/")
	sec := section{Title: "すべてのイシュー", Mode: "list", Query: p.Config.Query}
	q := u.Query()
	switch {
	case u.Path == "/" || u.Path == "/issues":
		if q.Has("q") && q.Get("q") != "" {
			sec.Title = "検索結果"
		}
	case u.Path == "/archive":
		sec.Title = "アーカイブ"
		sec.Query = "archived:true"
	case len(parts) == 2 && (parts[0] == "projects" || parts[0] == "initiatives" || parts[0] == "views"):
		row := p.find(strings.TrimSuffix(parts[0], "s"), parts[1])
		if row == nil || row.Archived != "" {
			return false
		}
		sec.Title = row.Title
		switch row.Kind {
		case "initiative":
			sec.Initiative = row.ID
			sec.Query = ""
		case "project":
			sec.Query = "under:" + parts[1]
		case "view":
			p.ViewID = row.ID
			sec.Mode = row.Mode
			sec.Query = row.Query
		}
	default:
		return false
	}
	if sec.Initiative == 0 {
		if q.Has("q") {
			sec.Query = q.Get("q")
		}
		if view.ValidMode(q.Get("mode")) {
			sec.Mode = q.Get("mode")
		}
	}
	p.Current = sec
	if p.ViewID == 0 {
		p.Base = sec
	}
	return true
}

func (p *document) resolve(r *http.Request) bool {
	q := r.URL.Query()
	p.listing(&url.URL{Path: "/"})
	if r.URL.Path == "/" && !q.Has("q") && !q.Has("mode") {
		p.Screen = "dashboard"
		p.Title = "ダッシュボード"
		return true
	}
	if base, err := url.ParseRequestURI(q.Get("base")); err == nil && !strings.HasPrefix(base.Path, "/views/") {
		p.listing(base)
	}
	if p.listing(r.URL) {
		p.Screen = "list"
		p.Title = p.Current.Title
		return true
	}
	switch r.URL.Path {
	case "/search":
		p.Screen = "search"
		p.Title = "全文検索"
	case "/activity":
		p.Screen = "activity"
		p.Title = "アクティビティ"
	case "/settings/sprints":
		p.Screen = "settings"
		p.Title = "スプリント設定"
	case "/reviews", "/reviews/history":
		p.Screen = "reviews"
		p.Title = "未確認"
		if r.URL.Path == "/reviews/history" {
			p.Title = "回答履歴"
		}
	default:
		id := r.PathValue("id")
		resource := strings.Split(r.URL.Path, "/")[1]
		if resource == "reviews" {
			n, err := strconv.ParseInt(id, 10, 64)
			if err != nil || n <= 0 {
				return false
			}
			p.Screen = "reviews"
			p.ReviewID = n
			p.Title = "確認 " + id
			return true
		}
		kind := strings.TrimSuffix(resource, "s")
		p.Screen = "editor"
		if id == "new" {
			p.Title = map[string]string{"issue": "イシュー", "project": "プロジェクト", "initiative": "イニシアチブ", "view": "ビュー"}[kind] + "を追加"
			p.Editor = &item.Item{Kind: kind}
			if parent, err := strconv.ParseInt(q.Get("parent"), 10, 64); err == nil && parent > 0 {
				p.Editor.Parent = parent
			}
		} else {
			p.Editor = p.find(kind, id)
			if p.Editor == nil {
				return false
			}
			p.Title = p.Editor.Title
		}

	}
	return true
}

func pageRoutes(mux *http.ServeMux, files fs.FS, s app.Services) {
	layout, err := fs.ReadFile(files, "index.html")
	if err != nil {
		return
	}
	source := strings.Replace(string(layout), "<title>棋譜</title>", `<title>{{if ne .Path "/"}}{{.Title}} · {{end}}棋譜</title>`, 1)
	// Let the entry module mount the workspace before the first paint.
	source = strings.Replace(source, `<script type="module"`, `<script type="module" blocking="render"`, 1)
	source = strings.Replace(source, `<div id="app"></div>`, `<script type="application/json" id="page">{{.Document}}</script>
 <div id="app"><noscript><main><nav><a href="/issues">イシュー</a> · <a href="/reviews">確認事項</a> · <a href="/search">全文検索</a></nav>
 <h1>{{.Title}}</h1>
 {{if .Editor}}<p>{{.Editor.Body}}</p>{{else if eq .Screen "list"}}<ul>{{range .Rows}}<li><a href="/{{.Kind}}s/{{.ID}}">{{.Title}}</a></li>{{end}}</ul>{{end}}
 </main></noscript></div>`, 1)
	tmpl := template.Must(template.New("workspace").Parse(source))
	serve := func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if id := r.URL.Query().Get("issue"); (r.URL.Path == "/" || r.URL.Path == "/issues") && id != "" {
			if n, err := strconv.ParseInt(id, 10, 64); err == nil && n > 0 {
				http.Redirect(w, r, "/issues/"+strconv.FormatInt(n, 10), http.StatusFound)
				return
			}
			http.NotFound(w, r)
			return
		}
		items, err := s.Items.Summaries()
		if err != nil {
			http.Error(w, "項目を取得できません", 500)
			return
		}
		if items == nil {
			items = []item.Item{}
		}
		p := document{Config: s.Config, Items: items, Issues: []int64{}}
		if !p.resolve(r) {
			http.NotFound(w, r)
			return
		}
		if p.Editor != nil && p.Editor.Kind == "issue" && p.Editor.ID != 0 {
			detail, err := s.Items.Get("issue", p.Editor.ID)
			if err != nil {
				http.Error(w, "イシューを取得できません", 500)
				return
			}
			p.Editor = &detail
			p.Title = detail.Title
		}
		overlay := p.Screen != "list" && p.Screen != "editor" && p.Screen != "dashboard"
		if overlay {
			if from, err := url.ParseRequestURI(r.URL.Query().Get("from")); err == nil {
				if base, err := url.ParseRequestURI(from.Query().Get("base")); err == nil && !strings.HasPrefix(base.Path, "/views/") {
					p.listing(base)
				}
				p.listing(from)
			}
		}
		if p.ReviewID > 0 {
			result, err := s.Reviews.List(review.ReviewFilter{ID: p.ReviewID, State: "all"})
			if err != nil {
				http.Error(w, "確認事項を取得できません", 500)
				return
			}
			if len(result.Reviews) == 0 {
				http.NotFound(w, r)
				return
			}
		}
		var rows []*item.Item
		if (p.Screen == "list" || overlay) && p.Current.Initiative != 0 {
			for n := range items {
				i := &items[n]
				if i.Kind == "project" && i.Parent == p.Current.Initiative && i.Archived == "" {
					rows = append(rows, i)
				}
			}
		} else if p.Screen == "list" || overlay {
			p.Issues, err = s.Items.IssueIDs(p.Current.Query)
			if err != nil {
				http.Error(w, "イシューを取得できません", 500)
				return
			}
			// Both lists are ordered by ID. Reuse the summaries for the noscript links.
			for n := range items {
				if len(rows) == len(p.Issues) {
					break
				}
				if p.Issues[len(rows)] == items[n].ID {
					rows = append(rows, &items[n])
				}
			}
		}
		// Include counts in the first render so badges never push cards or dashboard sections down.
		// The client retries via the counts endpoint if this optional read fails.
		p.Pending, _ = s.Reviews.Counts()
		var buf bytes.Buffer
		if err := tmpl.Execute(&buf, struct {
			Document document
			Title    string
			Editor   *item.Item
			Screen   string
			Path     string
			Rows     []*item.Item
		}{p, p.Title, p.Editor, p.Screen, r.URL.Path, rows}); err != nil {
			http.Error(w, "画面を表示できません", 500)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Write(buf.Bytes())
	}
	for _, path := range []string{"/{$}", "/issues", "/issues/{id}", "/projects/{id}", "/projects/{id}/edit", "/initiatives/{id}", "/initiatives/{id}/edit", "/views/{id}", "/views/{id}/edit", "/archive", "/search", "/activity", "/settings/sprints", "/reviews", "/reviews/{id}"} {
		mux.HandleFunc("GET "+path, serve)
	}
}
