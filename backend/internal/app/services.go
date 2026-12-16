package app

import (
	"github.com/s4na/kifu/internal/account"
	"github.com/s4na/kifu/internal/activity"
	"github.com/s4na/kifu/internal/comment"
	"github.com/s4na/kifu/internal/item"
	"github.com/s4na/kifu/internal/persistence/sqlite"
	"github.com/s4na/kifu/internal/review"
	"github.com/s4na/kifu/internal/search"
	"github.com/s4na/kifu/internal/sprint"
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
	Comments      comment.Service
	Reviews       review.Service
	db            sqlite.DB
}

func New(db sqlite.DB) Services {
	return Services{
		Accounts: account.Service{DB: db},
		Search:   search.Service{DB: db},
		Activity: activity.Service{DB: db},
		Sprints:  sprint.Service{DB: db},
		Items:    item.Service{DB: db, Users: []string{}},
		Comments: comment.Service{DB: db},
		Reviews:  review.Service{DB: db},
		db:       db,
	}
}
