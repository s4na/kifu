package review

import (
	"context"
	"time"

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
	//declscope:shared // Use the clock supplied by the application for operation timestamps.
	now func() time.Time
	//declscope:shared // Operations in the review slice share one injected store.
	store           Store
	RequireReviewer bool
	Directory       directory.Directory
	Platforms       Platforms
}

func New(store Store, now func() time.Time) Service { return Service{now: now, store: store} }

func (s Service) Counts() ([]PendingCount, error) { return s.store.Counts() }
