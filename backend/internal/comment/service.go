package comment

import "github.com/s4na/kifu/internal/directory"

type Store interface {
	Insert(c Comment, recipients map[string]bool) (Comment, error)
	List(target CommentTarget) (CommentList, error)
}

type Service struct {
	//declscope:shared // Operations in the comment slice share one injected store.
	store     Store
	Directory directory.Directory
}

func New(store Store, d directory.Directory) Service { return Service{store: store, Directory: d} }

func (s Service) List(target CommentTarget) (CommentList, error) { return s.store.List(target) }
