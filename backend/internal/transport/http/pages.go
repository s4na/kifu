package http

import (
	"bytes"
	"compress/gzip"
	"context"
	_ "embed"
	"html/template"
	"io/fs"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"github.com/s4na/kifu/internal/app"
	"github.com/s4na/kifu/internal/issue"
	"github.com/s4na/kifu/internal/item"
	"github.com/s4na/kifu/internal/review"
	"github.com/s4na/kifu/internal/view"
)

// A document is selected by Go on every navigation. Solid enhances the delivered page.
//
//declscope:shared // Page handlers and rendering use the same document state.
type document struct {
	Progress     []item.IssueProgress  `json:"progress,omitempty"`
	DataVersion  string                `json:"dataVersion,omitempty"`
	ProjectIDs   []int64               `json:"projectIds,omitempty"`
	Title        string                `json:"title"`
	Screen       string                `json:"screen"`
	Config       app.Config            `json:"config"`
	Items        []item.Item           `json:"items"`
	Issues       []int64               `json:"issues"`
	Next         map[string]int64      `json:"next,omitempty"`
	Pending      []review.PendingCount `json:"pending"`
	Base         section               `json:"base"`
	Current      section               `json:"current"`
	ScopedViews  []view.ScopedView     `json:"scopedViews,omitempty"`
	ScopedViewID int64                 `json:"scopedViewId,omitempty"`
	ViewID       int64                 `json:"viewId,omitempty"`
	Editor       *item.Item            `json:"editor,omitempty"`
	ReviewID     int64                 `json:"reviewId,omitempty"`
}
type section struct {
	Scope      string `json:"scope,omitempty"`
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
	sec := section{Scope: "issues", Title: "すべてのイシュー", Mode: "list", Query: p.Config.Query}
	q := u.Query()
	switch {
	case u.Path == "/" || u.Path == "/issues":
		if q.Has("q") && q.Get("q") != "" {
			sec.Title = "検索結果"
			if q.Get("q") == "project:none" {
				sec.Title = "プロジェクト未登録のイシュー"
			}
		}
	case u.Path == "/archive":
		sec.Title = "アーカイブ"
		sec.Query = "archived:true"
	case len(parts) == 2 && parts[0] == "views" && strings.HasPrefix(parts[1], "s"):
		for _, v := range p.ScopedViews {
			if parts[1] == "s"+strconv.FormatInt(v.ID, 10) {
				p.ScopedViewID = v.ID
				sec.Scope = "scoped:" + parts[1][1:]
				sec.Title, sec.Mode, sec.Query = v.Title, v.Mode, v.Query
				break
			}
		}
		if p.ScopedViewID == 0 {
			return false
		}
	case len(parts) == 2 && (parts[0] == "projects" || parts[0] == "initiatives" || parts[0] == "views"):
		row := p.find(strings.TrimSuffix(parts[0], "s"), parts[1])
		if row == nil || row.Archived != "" {
			return false
		}
		sec.Title = row.Title
		sec.Scope = row.Kind + ":" + parts[1]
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
	if sec.Initiative != 0 && q.Get("mode") == "kanban" {
		sec.Mode = "kanban"
	}
	if sec.Initiative == 0 {
		if q.Has("q") {
			sec.Query = q.Get("q")
		}
		if view.ValidMode(q.Get("mode")) {
			sec.Mode = q.Get("mode")
		}
	}
	sec.Query = view.CleanQuery(sec.Query)
	p.Current = sec
	if p.ViewID == 0 && p.ScopedViewID == 0 {
		p.Base = sec
	}
	return true
}

func (p *document) resolve(r *http.Request) bool {
	q := r.URL.Query()
	p.listing(&url.URL{Path: "/"})
	if r.URL.Path == "/" && !q.Has("q") && !q.Has("mode") {
		p.Screen = "dashboard"
		p.Title = "今日"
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
	case "/initiatives":
		p.Screen, p.Title = "initiatives", "目標"
	case "/projects":
		p.Screen, p.Title = "projects", "プロジェクト"
		if q.Get("initiative") == "none" {
			p.Title = "目標に属さないプロジェクト"
		}
	case "/search":
		p.Screen = "search"
		p.Title = "全文検索"
	case "/work":
		p.Screen, p.Title = "work", "カレンダー"
	case "/chat":
		p.Screen, p.Title = "chat", "チャット"
	case "/activity":
		p.Screen = "activity"
		p.Title = "アクティビティ"
	case "/settings":
		p.Screen, p.Title = "settings", "設定"
	case "/calendars":
		p.Screen, p.Title = "calendars", "営業日カレンダー"
	case "/members":
		if p.Config.Directory == nil {
			return false
		}
		p.Screen, p.Title = "members", "メンバーとグループ"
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
			p.Title = map[string]string{"issue": "イシュー", "project": "プロジェクト", "initiative": "目標", "view": "ビュー"}[kind] + "を追加"
			p.Editor = &item.Item{Kind: kind}
			if parent, err := strconv.ParseInt(q.Get("parent"), 10, 64); err == nil && parent > 0 {
				p.Editor.Parent = parent
			}
		} else {
			if p.Editor == nil {
				p.Editor = p.find(kind, id)
			}
			if p.Editor == nil {
				return false
			}
			p.Title = p.Editor.Title
		}

	}
	return true
}

func (p *document) load(ctx context.Context, svc item.Service) ([]item.Item, error) {
	if p.Screen != "list" && p.Screen != "dashboard" && p.Screen != "search" {
		return nil, nil
	}
	b := item.Browse{Mode: p.Current.Mode, Query: p.Current.Query}
	if p.Screen == "dashboard" {
		b = item.Browse{Mode: "dashboard", Query: "archived:all"}
	} else if id := p.Current.Initiative; id != 0 {
		b = item.Browse{Mode: "progress", Query: "archived:all under:" + strconv.FormatInt(id, 10)}
	} else if b.Query == "archived:true" {
		archived, err := svc.Browse(ctx, item.Browse{Mode: "navigation", Query: b.Query})
		if err != nil {
			return nil, err
		}
		p.Items = append(p.Items, archived.Items...)
	}
	b.Scope = p.Current.Scope
	columns := []string{""}
	if b.Mode == "kanban" {
		columns = issue.Statuses()
	}
	var rows []item.Item
	for _, column := range columns {
		b.Status = column
		page, err := svc.Browse(ctx, b)
		if err != nil {
			return nil, err
		}
		p.ProjectIDs = page.ProjectIDs
		if page.Next != 0 {
			p.Next[column] = page.Next
		}
		p.Items = append(p.Items, page.Items...)
		if b.Mode == "dashboard" {
			for _, i := range page.Items {
				if i.Status == "in_progress" && i.Archived == "" {
					rows = append(rows, i)
				}
			}
		} else if b.Mode != "progress" {
			rows = append(rows, page.Items...)
			for _, i := range page.Items {
				p.Issues = append(p.Issues, i.ID)
			}
		}
	}
	if b.Mode == "progress" {
		for _, i := range p.Items {
			if i.Kind == "project" && i.Parent == p.Current.Initiative && i.Archived == "" {
				rows = append(rows, i)
			}
		}
	}
	return rows, nil
}

//go:embed preview.html
var preview string

//declscope:shared // Server setup installs the page endpoints together.
func pageRoutes(mux *http.ServeMux, files fs.FS, s app.Services) {
	layout, err := fs.ReadFile(files, "index.html")
	if err != nil {
		return
	}
	source := strings.Replace(string(layout), "<title>棋譜</title>", `<title>{{if ne .Path "/"}}{{.Title}} · {{end}}棋譜</title>`, 1)
	source = strings.Replace(source, `<div id="app"></div>`, preview, 1)
	tmpl := template.Must(template.New("workspace").Parse(source))
	serve := withMember(s, func(s app.Services, w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if r.URL.Path == "/settings/sprints" {
			http.Redirect(w, r, "/settings", http.StatusFound)
			return
		}
		if id := r.URL.Query().Get("issue"); (r.URL.Path == "/" || r.URL.Path == "/issues") && id != "" {
			if n, err := strconv.ParseInt(id, 10, 64); err == nil && n > 0 {
				http.Redirect(w, r, "/issues/"+strconv.FormatInt(n, 10), http.StatusFound)
				return
			}
			http.NotFound(w, r)
			return
		}
		if err := s.RefreshDemoDates(); err != nil {
			http.Error(w, "デモの日付を更新できません", http.StatusInternalServerError)
			return
		}
		version := s.DataVersion(r.Context())
		nav, err := s.Items.Browse(r.Context(), item.Browse{Mode: navigationMode(r.URL.Path)})
		if err != nil {
			http.Error(w, "項目を取得できません", 500)
			return
		}
		p := document{DataVersion: version, Config: s.Config, Items: nav.Items, Progress: nav.Progress, Issues: []int64{}, Next: map[string]int64{}}
		if s.Config.Me != "" {
			p.ScopedViews, err = s.ScopedViews.ListScopedViews(view.ScopedFilter{})
			if err != nil {
				http.Error(w, "保存したビューを取得できません", http.StatusInternalServerError)
				return
			}
		}
		// A direct link can point to an archived item or an issue outside any loaded page.
		if id, err := strconv.ParseInt(r.PathValue("id"), 10, 64); err == nil && id > 0 && (strings.HasPrefix(r.URL.Path, "/issues/") || strings.HasSuffix(r.URL.Path, "/edit")) {
			rows, err := s.Items.List(item.Filter{ID: id, Query: "archived:all"})
			if err != nil {
				http.Error(w, "項目を取得できません", 500)
				return
			}
			if len(rows) > 0 && rows[0].Kind == strings.TrimSuffix(strings.Split(r.URL.Path, "/")[1], "s") {
				p.Editor = &rows[0]
			}
		}
		if !p.resolve(r) {
			http.NotFound(w, r)
			return
		}
		if p.Screen == "search" {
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
		rows, err := p.load(r.Context(), s.Items)
		if err != nil {
			http.Error(w, "イシューを取得できません", 500)
			return
		}
		// Include counts in the first render so badges never push cards or dashboard sections down.
		// The client retries via the counts endpoint if this optional read fails.
		p.Pending, _ = s.Reviews.Counts()
		var buf bytes.Buffer
		if err := tmpl.Execute(&buf, struct {
			Document document
			Title    string
			Editor   *item.Item
			Path     string
			Rows     []item.Item
		}{p, p.Title, p.Editor, r.URL.Path, rows}); err != nil {
			http.Error(w, "画面を表示できません", 500)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Add("Vary", "Accept-Encoding")
		if acceptsGzip(r) {
			w.Header().Set("Content-Encoding", "gzip")
			z, _ := gzip.NewWriterLevel(w, gzip.BestSpeed)
			_, _ = z.Write(buf.Bytes())
			_ = z.Close()
			return
		}
		_, _ = w.Write(buf.Bytes())
	})
	for _, path := range []string{"/{$}", "/initiatives", "/projects", "/issues", "/issues/{id}", "/projects/{id}", "/projects/{id}/edit", "/initiatives/{id}", "/initiatives/{id}/edit", "/views/{id}", "/views/{id}/edit", "/archive", "/work", "/search", "/chat", "/activity", "/members", "/calendars", "/settings", "/settings/sprints", "/reviews", "/reviews/{id}"} {
		mux.HandleFunc("GET "+path, serve)
	}
}

func navigationMode(path string) string {
	if path == "/initiatives" || path == "/projects" {
		return "directory"
	}
	return "navigation"
}
