package app

import (
	"github.com/s4na/kifu/internal/domain/account"
	"github.com/s4na/kifu/internal/domain/activity"
	"github.com/s4na/kifu/internal/domain/comment"
	"github.com/s4na/kifu/internal/domain/issue"
	"github.com/s4na/kifu/internal/domain/item"
	"github.com/s4na/kifu/internal/domain/review"
	"github.com/s4na/kifu/internal/domain/search"
	"github.com/s4na/kifu/internal/domain/sprint"
)

type Config struct {
	Collaboration bool             `json:"collaboration,omitempty"`
	Users         []string         `json:"users,omitempty"`
	Platforms     review.Platforms `json:"review_platforms"`
	Mode          string           `json:"mode"`
	Query         string           `json:"query"`
}

type Services struct {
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

func New(db Repositories) Services {
	return Services{
		Accounts:  account.Service{Repo: db},
		Search:    search.Service{Repo: db},
		Activity:  activity.Service{Repo: db},
		Sprints:   sprint.Service{Repo: db},
		Items:     item.Service{Repo: db, Users: []string{}},
		Board:     issue.Service{Repo: db},
		Comments:  comment.Service{Repo: db},
		Reviews:   review.Service{Repo: db},
		ResetDemo: db.ResetDemo,
	}
}
