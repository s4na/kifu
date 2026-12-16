package app

import (
	"github.com/s4na/kifu/internal/domain/account"
	"github.com/s4na/kifu/internal/domain/activity"
	"github.com/s4na/kifu/internal/domain/comment"
	"github.com/s4na/kifu/internal/domain/directory"
	"github.com/s4na/kifu/internal/domain/issue"
	"github.com/s4na/kifu/internal/domain/item"
	"github.com/s4na/kifu/internal/domain/notification"
	"github.com/s4na/kifu/internal/domain/review"
	"github.com/s4na/kifu/internal/domain/search"
	"github.com/s4na/kifu/internal/domain/sprint"
	"github.com/s4na/kifu/internal/domain/view"
)

type Config struct {
	Workspace       string               `json:"workspace"`
	DirectorySource string               `json:"directory_source,omitempty"`
	ReadOnly        bool                 `json:"read_only,omitzero"`
	Me              string               `json:"me,omitempty"`
	Directory       *directory.Directory `json:"directory,omitempty"`
	Collaboration   bool                 `json:"collaboration,omitempty"`
	Users           []string             `json:"users,omitempty"`
	Platforms       review.Platforms     `json:"review_platforms"`
	Mode            string               `json:"mode"`
	Query           string               `json:"query"`
}

type Services struct {
	scoped        func(string, directory.Directory) Repositories
	roster        directory.Directory
	legacyUsers   []string
	logins        map[string]string
	Calendars     issue.CalendarRepository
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
	Board         issue.Service
	Comments      comment.Service
	Reviews       review.Service
	ResetDemo     func() error
}

type Repositories interface {
	issue.CalendarRepository
	directory.Repository
	notification.Repository
	view.ScopedRepository
	account.Repository
	search.Repository
	activity.Repository
	sprint.Repository
	item.Repository
	issue.Repository
	comment.Repository
	review.Repository
	ResetDemo() error
}

func New[D interface {
	Repositories
	WithDirectory(string, directory.Directory) D
}](db D) Services {
	s := Services{scoped: func(actor string, d directory.Directory) Repositories { return db.WithDirectory(actor, d) }}
	s.Config.Users = []string{}
	s.bind(db)
	return s
}

func (s *Services) bind(db Repositories) {
	s.Calendars = db
	s.People = directory.Service{Repo: db}
	s.Notifications = notification.Service{Repo: db}
	s.ScopedViews = view.ScopedService{Repo: db}
	s.Accounts = account.Service{Repo: db}
	s.Search = search.Service{Repo: db}
	s.Activity = activity.Service{Repo: db}
	s.Sprints = sprint.Service{Repo: db}
	s.Items = item.Service{Repo: db, Users: s.Config.Users}
	s.Board = issue.Service{Repo: db}
	s.Comments = comment.Service{Repo: db}
	s.Reviews = review.Service{Repo: db, Platforms: s.Config.Platforms}
	s.ResetDemo = db.ResetDemo
}
