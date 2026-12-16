package app

import (
	"github.com/s4na/kifu/internal/domain/comment"
	"github.com/s4na/kifu/internal/domain/issue"
	"github.com/s4na/kifu/internal/domain/item"
	"github.com/s4na/kifu/internal/domain/review"
	"github.com/s4na/kifu/internal/domain/sprint"
)

type Config struct {
	Platforms review.Platforms `json:"review_platforms"`
	Mode      string           `json:"mode"`
	Query     string           `json:"query"`
}

type Services struct {
	Sprints   sprint.Service
	Config    Config
	Items     item.Service
	Board     issue.Service
	Comments  comment.Service
	Reviews   review.Service
	ResetDemo func() error
}

type Repositories interface {
	sprint.Repository
	item.Repository
	issue.Repository
	comment.Repository
	review.Repository
	ResetDemo() error
}

func New(db Repositories) Services {
	return Services{
		Sprints:   sprint.Service{Repo: db},
		Items:     item.Service{Repo: db},
		Board:     issue.Service{Repo: db},
		Comments:  comment.Service{Repo: db},
		Reviews:   review.Service{Repo: db},
		ResetDemo: db.ResetDemo,
	}
}
