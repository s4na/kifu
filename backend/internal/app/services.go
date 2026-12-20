package app

import (
	"context"
	"slices"

	"github.com/s4na/kifu/internal/account"
	"github.com/s4na/kifu/internal/activity"
	"github.com/s4na/kifu/internal/calendar"
	"github.com/s4na/kifu/internal/comment"
	"github.com/s4na/kifu/internal/directory"
	"github.com/s4na/kifu/internal/item"
	"github.com/s4na/kifu/internal/notification"
	"github.com/s4na/kifu/internal/persistence/sqlite"
	"github.com/s4na/kifu/internal/review"
	"github.com/s4na/kifu/internal/search"
	"github.com/s4na/kifu/internal/sprint"
	"github.com/s4na/kifu/internal/view"
)

type Config struct {
	BrowserDictation bool                 `json:"browser_dictation,omitempty"`
	Workspace        string               `json:"workspace"`
	DirectorySource  string               `json:"directory_source,omitempty"`
	ReadOnly         bool                 `json:"read_only,omitzero"`
	Me               string               `json:"me,omitempty"`
	Directory        *directory.Directory `json:"directory,omitempty"`
	Collaboration    bool                 `json:"collaboration,omitempty"`
	Users            []string             `json:"users,omitempty"`
	Platforms        review.Platforms     `json:"review_platforms"`
	Mode             string               `json:"mode"`
	Query            string               `json:"query"`
}

type Services struct {
	db            sqlite.DB
	roster        directory.Directory
	legacyUsers   []string
	logins        map[string]string
	Calendars     calendar.Service
	People        directory.Service
	Notifications notification.Service
	ScopedViews   view.ScopedService
	Accounts      account.Service
	Auth          Auth
	Collaboration Collaboration `json:"-"`
	Search        search.Service
	Activity      activity.Service
	Sprints       sprint.Service
	Config        Config
	Items         item.Service
	Comments      comment.Service
	Reviews       review.Service
}

// DataVersion samples one connection in one statement. SQLite's data_version
// only tracks other connections, and both counters restart on reconnect.
func (s Services) DataVersion(ctx context.Context) string {
	var version string
	if s.db.DB != nil {
		_ = s.db.QueryRowContext(ctx, "SELECT kifu_connection() || ':' || data_version || ':' || total_changes() FROM pragma_data_version").Scan(&version)
	}
	return version
}

func New(db sqlite.DB) Services {
	s := Services{db: db}
	s.Config.Users = []string{}
	s.bind("", directory.Directory{})
	return s
}

func (s *Services) bind(actor string, d directory.Directory) {
	db := s.db
	db.Actor = actor
	var teams []string
	members := map[string][]string{}
	for _, team := range d.Teams {
		if actor != "" && slices.Contains(team.Members, actor) {
			teams = append(teams, team.ID)
		}
		members[team.ID] = team.Members
	}
	for _, group := range d.Groups {
		members[group.ID] = group.Members
	}

	s.Calendars = calendar.Service{DB: db}
	s.People = directory.Service{DB: db, Directory: d}
	s.Notifications = notification.Service{DB: db}
	s.ScopedViews = view.ScopedService{DB: db, Teams: teams}
	s.Accounts = account.Service{DB: db}
	s.Search = search.Service{DB: db}
	s.Activity = activity.Service{DB: db}
	s.Sprints = sprint.Service{DB: db}
	s.Items = item.Service{DB: db, Users: s.Config.Users, Directory: d, Members: members}
	s.Comments = comment.Service{DB: db, Directory: d}
	s.Reviews = review.Service{DB: db, RequireReviewer: s.Auth.Password || s.Collaboration.Enabled, Platforms: s.Config.Platforms, Directory: d}
}
