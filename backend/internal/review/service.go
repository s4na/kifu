package review

import (
	"context"

	"github.com/s4na/kifu/internal/directory"
)

type Store interface {
	Actor() string
	Counts() ([]PendingCount, error)
	Insert(r Review) (Review, error)
	List(f Search) (ReviewList, error)
	Receive(ctx context.Context, keys []string) (Delivery, error)
	RecordAnswer(r Review) (Review, error)
}

type Service struct {
	//declscope:shared // Operations in the review slice share one injected store.
	store           Store
	RequireReviewer bool
	Directory       directory.Directory
	Platforms       Platforms
}

func New(store Store) Service { return Service{store: store} }

func (s Service) Counts() ([]PendingCount, error) { return s.store.Counts() }
