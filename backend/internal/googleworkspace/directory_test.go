package googleworkspace

import (
	"context"
	"errors"
	"io"
	"net/http"
	"reflect"
	"strings"
	"testing"

	"github.com/s4na/kifu/internal/directory"
)

type roundTrip func(*http.Request) (*http.Response, error)

func (fn roundTrip) RoundTrip(req *http.Request) (*http.Response, error) { return fn(req) }

func response(body string) *http.Response {
	return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(body))}
}

func TestLoadSelectedGroups(t *testing.T) {
	pages := []struct{ path, cursor, body string }{
		{"users", "", `{"users":[
			{"id":"2","primaryEmail":"blue@example.invalid","name":{"displayName":"XXX XX","fullName":"XX XXX"},"organizations":[{"title":" 企画 "},{"title":"開発"},{"title":"企画"}]},
			{"id":"guest","isGuestUser":true},{"id":"hidden","includeInGlobalAddressList":false},
			{"id":"suspended","suspended":true},{"id":"past","archived":true}
		],"nextPageToken":"user+2"}`},
		{"users", "user+2", `{"users":[{"id":"1","primaryEmail":"green@example.invalid","name":{"fullName":"X XX"}},{"id":"3","primaryEmail":"other@example.invalid"}]}`},
		{"groups", "", `{"groups":[{"id":"other"}],"nextPageToken":"group/2"}`},
		{"groups", "group/2", `{"groups":[{"id":"t","name":"開発部"},{"id":"g","email":"event@example.invalid"}]}`},
		{"groups/t/members", "", `{"members":[
			{"id":"2","type":"USER"},{"id":"guest","type":"USER"},{"id":"hidden","type":"USER"},
			{"id":"suspended","type":"USER"},{"id":"past","type":"USER"},{"id":"external","type":"USER"},
			{"id":"3","type":"GROUP"},{"type":"CUSTOMER"}
		],"nextPageToken":"member 2"}`},
		{"groups/t/members", "member 2", `{"members":[{"id":"1","type":"USER"},{"id":"2","type":"USER"}]}`},
		{"groups/g/members", "", `{}`},
	}
	transport := roundTrip(func(req *http.Request) (*http.Response, error) {
		if len(pages) == 0 {
			t.Fatal("unexpected extra request")
		}
		want := pages[0]
		pages = pages[1:]
		u := req.URL
		q := u.Query()
		if req.Method != "GET" || u.Scheme != "https" || u.Host != "admin.googleapis.com" || u.Path != "/admin/directory/v1/"+want.path ||
			req.Header.Get("Authorization") != "Bearer sample-token" || strings.Contains(u.String(), "sample-token") {
			t.Fatal("unexpected Directory API request")
		}
		if q.Get("pageToken") != want.cursor || q.Get("maxResults") != "200" || !strings.Contains(q.Get("fields"), "nextPageToken") {
			t.Fatal(q)
		}
		if want.path == "groups" || want.path == "users" {
			if q.Get("customer") != "my_customer" || (want.path == "users" && q.Get("viewType") != "admin_view") {
				t.Fatal(q)
			}
		} else if q.Get("includeDerivedMembership") != "true" {
			t.Fatal(q)
		}
		return response(want.body), nil
	})
	d, err := load(t.Context(), Options{Teams: []string{"t"}, Groups: []string{"g"}}, "sample-token", transport)
	if err != nil || len(pages) != 0 {
		t.Fatal(err, len(pages))
	}
	want := directory.Directory{
		Users: []directory.User{
			{ID: "google:1", Nickname: "X XX", Email: "green@example.invalid"},
			{ID: "google:2", Nickname: "XXX XX", Email: "blue@example.invalid", Jobs: []string{"企画", "開発"}},
		},
		Teams:  []directory.Group{{ID: "google:t", Name: "開発部", Members: []string{"google:1", "google:2"}}},
		Groups: []directory.Group{{ID: "google:g", Name: "event@example.invalid", Members: []string{}}},
	}
	if !reflect.DeepEqual(d, want) {
		t.Fatalf("unexpected roster: %#v", d)
	}
}

const usersPage = `{"users":[{"id":"1","primaryEmail":"blue@example.invalid"}]}`

func TestLoadAllIncludesUnassignedUsers(t *testing.T) {
	d, err := load(t.Context(), Options{All: true}, "sample-token", roundTrip(func(req *http.Request) (*http.Response, error) {
		switch req.URL.Path {
		case "/admin/directory/v1/users":
			return response(usersPage), nil
		case "/admin/directory/v1/groups":
			return response(`{"groups":[{"id":"team","name":"企画"}]}`), nil
		case "/admin/directory/v1/groups/team/members":
			return response(`{}`), nil
		}
		t.Fatal("unexpected request")
		return nil, nil
	}))
	if err != nil || len(d.Users) != 1 || d.Users[0].Nickname != "blue" || len(d.Groups) != 1 || d.Groups[0].ID != "google:team" {
		t.Fatal(d, err)
	}
}

func TestRejectPartialRosters(t *testing.T) {
	for _, tt := range []struct {
		name  string
		pages []string
	}{
		{"repeated cursor", []string{`{"nextPageToken":"same"}`, `{"nextPageToken":"same"}`}},
		{"missing group", []string{usersPage, `{}`}},
		{"nobody selected", []string{usersPage, `{"groups":[{"id":"group","name":"企画"}]}`, `{}`}},
		{"bad page", []string{usersPage, `{"groups":[{"id":"group","name":"企画"}]}`, `{"members":[`}},
		{"invalid group name", []string{usersPage, `{"groups":[{"id":"group","name":"主催\n企画"}]}`, `{"members":[{"id":"1","type":"USER"}]}`}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			d, err := load(t.Context(), Options{Groups: []string{"group"}}, "sample-token", roundTrip(func(*http.Request) (*http.Response, error) {
				if len(tt.pages) == 0 {
					t.Fatal("unexpected extra request")
				}
				body := tt.pages[0]
				tt.pages = tt.pages[1:]
				return response(body), nil
			}))
			if err == nil || len(tt.pages) != 0 || !reflect.DeepEqual(d, directory.Directory{}) {
				t.Fatal(d, err)
			}
		})
	}
}

func TestRejectInvalidOptionsBeforeRequest(t *testing.T) {
	for _, o := range []Options{{}, {Teams: []string{"invalid/id"}}, {Teams: []string{"same"}, Groups: []string{"same"}}} {
		if err := o.Validate(); err == nil {
			t.Fatal("invalid scope accepted")
		}
	}
	if _, err := Load(t.Context(), Options{All: true}, " "); err == nil {
		t.Fatal("empty credentials accepted")
	}
}

func TestNoRedirectOrCredentialDisclosure(t *testing.T) {
	for _, code := range []int{0, 302, 403} {
		calls := 0
		_, err := load(t.Context(), Options{All: true}, "sample-token", roundTrip(func(r *http.Request) (*http.Response, error) {
			calls++
			if _, ok := r.Context().Deadline(); !ok {
				t.Fatal("request lacks timeout")
			}
			if code == 0 {
				return nil, errors.New("sample-token")
			}
			resp := response("sample-token")
			resp.StatusCode = code
			resp.Header = http.Header{"Location": {"https://admin.googleapis.com/unexpected"}}
			return resp, nil
		}))
		if calls != 1 || err == nil || strings.Contains(err.Error(), "sample-token") {
			t.Fatal(calls, err)
		}
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	_, err := load(ctx, Options{All: true}, "sample-token", roundTrip(func(req *http.Request) (*http.Response, error) {
		return nil, req.Context().Err()
	}))
	if !errors.Is(err, context.Canceled) {
		t.Fatal(err)
	}
}
