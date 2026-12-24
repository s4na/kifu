package app

import (
	"context"
	"slices"

	"github.com/s4na/kifu/internal/account"
	accountstore "github.com/s4na/kifu/internal/account/store"
	"github.com/s4na/kifu/internal/activity"
	activitystore "github.com/s4na/kifu/internal/activity/store"
	"github.com/s4na/kifu/internal/calendar"
	calendarstore "github.com/s4na/kifu/internal/calendar/store"
	"github.com/s4na/kifu/internal/comment"
	commentstore "github.com/s4na/kifu/internal/comment/store"
	"github.com/s4na/kifu/internal/directory"
	directorystore "github.com/s4na/kifu/internal/directory/store"
	"github.com/s4na/kifu/internal/item"
	itemstore "github.com/s4na/kifu/internal/item/store"
	"github.com/s4na/kifu/internal/notification"
	notificationstore "github.com/s4na/kifu/internal/notification/store"
	"github.com/s4na/kifu/internal/persistence/sqlite"
	"github.com/s4na/kifu/internal/review"
	reviewstore "github.com/s4na/kifu/internal/review/store"
	"github.com/s4na/kifu/internal/search"
	searchstore "github.com/s4na/kifu/internal/search/store"
	"github.com/s4na/kifu/internal/sprint"
	sprintstore "github.com/s4na/kifu/internal/sprint/store"
	"github.com/s4na/kifu/internal/view"
	viewstore "github.com/s4na/kifu/internal/view/store"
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
	//declscope:shared // Service wiring and application lifecycle operate on the same database.
	db sqlite.DB
	//declscope:shared // Service binding and directory updates use the same roster.
	roster directory.Directory
	//declscope:shared // Directory setup retains users from the legacy configuration.
	legacyUsers []string
	//declscope:shared // Directory refresh and actor lookup share the login index.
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

//declscope:shared // Startup and actor changes must wire the same services.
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

	s.Calendars = calendar.New(calendarstore.Repository{DB: db})
	s.People = directory.New(directorystore.Repository{DB: db}, actor, d)
	s.Notifications = notification.New(notificationstore.Repository{DB: db})
	s.ScopedViews = view.New(viewstore.Repository{DB: db, Teams: teams})
	s.Accounts = account.New(accountstore.Repository{DB: db})
	s.Search = search.New(searchstore.Repository{DB: db})
	s.Activity = activity.New(activitystore.Repository{DB: db})
	s.Sprints = sprint.New(sprintstore.Repository{DB: db})
	items := itemstore.Repository{DB: db, Directory: d, Members: members}
	s.Items = item.New(items.Ports())
	s.Items.Users = s.Config.Users
	s.Comments = comment.New(commentstore.Repository{DB: db}, d)
	s.Reviews = review.New(reviewstore.Repository{DB: db})
	s.Reviews.RequireReviewer = s.Auth.Password || s.Collaboration.Enabled
	s.Reviews.Platforms = s.Config.Platforms
	s.Reviews.Directory = d
}
