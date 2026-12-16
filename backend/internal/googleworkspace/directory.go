// Package googleworkspace reads the organization's roster via the Directory API.
package googleworkspace

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"maps"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/s4na/kifu/internal/domain/directory"
)

type Options struct {
	Teams  []string `yaml:"teams"`
	Groups []string `yaml:"groups"`
	All    bool     `yaml:"all"`
}

// The "google:" prefix also counts towards the 128-character directory ID limit.
var validID = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,121}$`)
var errResponse = errors.New("Google Directory API の応答を読み取れませんでした")

func (o Options) Validate() error {
	if !o.All && len(o.Teams)+len(o.Groups) == 0 {
		return errors.New("Google の取り込み対象を teams、groups または all で指定してください")
	}
	seen := map[string]bool{}
	for _, id := range slices.Concat(o.Teams, o.Groups) {
		if !validID.MatchString(id) || seen[id] {
			return errors.New("Google グループの ID と重複を確認してください")
		}
		seen[id] = true
	}
	return nil
}

// Load only returns a roster after every selected group has been retrieved.
func Load(ctx context.Context, options Options, token string) (directory.Directory, error) {
	return load(ctx, options, token, nil)
}

func load(ctx context.Context, options Options, token string, transport http.RoundTripper) (directory.Directory, error) {
	if err := options.Validate(); err != nil {
		return directory.Directory{}, err
	}
	token = strings.TrimSpace(token)
	if token == "" {
		return directory.Directory{}, errors.New("Google Workspace のアクセストークンを設定してください")
	}
	c := client{token, &http.Client{
		Transport:     transport,
		Timeout:       30 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}}
	users, err := c.users(ctx)
	if err != nil {
		return directory.Directory{}, err
	}
	groups, err := c.list(ctx, "groups")
	if err != nil {
		return directory.Directory{}, err
	}

	roster := directory.Directory{Teams: []directory.Group{}, Groups: []directory.Group{}}
	selected := map[string]bool{}
	found := map[string]bool{}
	for _, g := range groups.Groups {
		team := slices.Contains(options.Teams, g.ID)
		if !options.All && !team && !slices.Contains(options.Groups, g.ID) {
			continue
		}
		if !validID.MatchString(g.ID) || found[g.ID] {
			return directory.Directory{}, errResponse
		}
		found[g.ID] = true
		members, err := c.list(ctx, "groups/"+g.ID+"/members")
		if err != nil {
			return directory.Directory{}, err
		}
		// Nested groups can produce duplicates. Ignore users outside this customer's directory.
		ids := map[string]bool{}
		for _, m := range members.Members {
			if m.Type == "" || (m.Type == "USER" && !validID.MatchString(m.ID)) {
				return directory.Directory{}, errResponse
			}
			if u, ok := users[m.ID]; m.Type == "USER" && ok {
				ids[u.ID] = true
				selected[m.ID] = true
			}
		}
		group := directory.Group{ID: "google:" + g.ID, Name: cmp.Or(strings.TrimSpace(g.Name), strings.TrimSpace(g.Email)), Members: slices.Sorted(maps.Keys(ids))}
		if team {
			roster.Teams = append(roster.Teams, group)
		} else {
			roster.Groups = append(roster.Groups, group)
		}
	}
	for _, id := range slices.Concat(options.Teams, options.Groups) {
		if !found[id] {
			return directory.Directory{}, errors.New("指定した Google グループが見つかりません。ID と閲覧権限を確認してください")
		}
	}
	for _, id := range slices.Sorted(maps.Keys(users)) {
		if options.All || selected[id] {
			roster.Users = append(roster.Users, users[id])
		}
	}
	if len(roster.Users) == 0 {
		return directory.Directory{}, errors.New("Google Workspace の取り込み対象が 0 人です")
	}
	return directory.Settings{Directory: roster}.Load(nil)
}

type client struct {
	token string
	http  *http.Client
}

func (c client) users(ctx context.Context) (map[string]directory.User, error) {
	data, err := c.list(ctx, "users")
	if err != nil {
		return nil, err
	}
	users := map[string]directory.User{}
	for _, u := range data.Users {
		if u.Suspended || u.Archived || u.IsGuestUser || u.IncludeInGlobalAddressList != nil && !*u.IncludeInGlobalAddressList {
			continue
		}
		email := strings.TrimSpace(u.PrimaryEmail)
		if _, exists := users[u.ID]; exists || !validID.MatchString(u.ID) || email == "" {
			return nil, errResponse
		}
		local, _, _ := strings.Cut(email, "@")
		jobs := map[string]bool{}
		for _, org := range u.Organizations {
			if job := strings.TrimSpace(org.Title); job != "" {
				jobs[job] = true
			}
		}
		users[u.ID] = directory.User{
			ID: "google:" + u.ID, Email: email, Jobs: slices.Sorted(maps.Keys(jobs)),
			Nickname: cmp.Or(strings.TrimSpace(u.Name.DisplayName), strings.TrimSpace(u.Name.FullName), local),
		}
	}
	return users, nil
}

// Only request the fields consumed by this adapter. An empty group can omit members.
type page struct {
	NextPageToken string
	Users         []struct {
		ID, PrimaryEmail                 string
		Name                             struct{ DisplayName, FullName string }
		Organizations                    []struct{ Title string }
		Suspended, Archived, IsGuestUser bool
		IncludeInGlobalAddressList       *bool
	}
	Groups  []struct{ ID, Name, Email string }
	Members []struct{ ID, Type string }
}

func (c client) list(ctx context.Context, path string) (page, error) {
	query := url.Values{"maxResults": {"200"}}
	switch path {
	case "users":
		query.Set("customer", "my_customer")
		query.Set("viewType", "admin_view")
		query.Set("fields", "nextPageToken,users(id,primaryEmail,name(displayName,fullName),organizations(title),suspended,archived,includeInGlobalAddressList,isGuestUser)")
	case "groups":
		query.Set("customer", "my_customer")
		query.Set("fields", "nextPageToken,groups(id,name,email)")
	default:
		query.Set("includeDerivedMembership", "true")
		query.Set("fields", "nextPageToken,members(id,type)")
	}
	seen := map[string]bool{}
	var all page
	for {
		p, err := c.get(ctx, path, query)
		if err != nil {
			return page{}, err
		}
		all.Users = append(all.Users, p.Users...)
		all.Groups = append(all.Groups, p.Groups...)
		all.Members = append(all.Members, p.Members...)
		if p.NextPageToken == "" {
			return all, nil
		}
		if seen[p.NextPageToken] {
			return page{}, errResponse
		}
		seen[p.NextPageToken] = true
		query.Set("pageToken", p.NextPageToken)
	}
}

func (c client) get(ctx context.Context, path string, query url.Values) (page, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://admin.googleapis.com/admin/directory/v1/"+path+"?"+query.Encode(), nil)
	if err != nil {
		return page{}, errResponse
	}
	req.Header.Set("Authorization", "Bearer "+c.token)
	resp, err := c.http.Do(req)
	if err != nil {
		if ctx.Err() != nil {
			return page{}, ctx.Err()
		}
		// Transport errors can contain the request URL or header values.
		return page{}, errors.New("Google Directory API との通信に失敗しました")
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return page{}, fmt.Errorf("Google Directory API から HTTP %d が返されました", resp.StatusCode)
	}
	const limit = 16 << 20
	data, err := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	var p *page
	if err != nil || len(data) > limit || json.Unmarshal(data, &p) != nil || p == nil {
		return page{}, errResponse
	}
	return *p, nil
}
