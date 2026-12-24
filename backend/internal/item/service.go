package item

import "context"

type Store interface {
	Archive(a Archive) (Archive, error)
	Browse(ctx context.Context, b Browse) (Page, error)
	CheckTodo(c TodoCheck) (TodoCheck, error)
	DeleteWork(t WorkTarget) (WorkTarget, error)
	GetWork(id int64) (WorkLog, error)
	IssueIDs(query string) ([]int64, error)
	List(f Filter) ([]Item, error)
	ListView(mode, query string) ([]Item, error)
	Lookup(ctx context.Context, q Lookup) ([]ItemOption, error)
	Move(m Move) (Move, error)
	Options(ctx context.Context, q OptionQuery) ([]ItemOption, error)
	Reorder(m Reorder) (Reorder, error)
	SaveWithChild(i Item, child *Item, users []string) (Item, error)
	SaveWork(w WorkLog, minutes int64) (WorkLog, error)
	Summaries() ([]Item, error)
	TreeRows(kind string, id int64) ([]TreeRow, error)
	Undo(req UndoRequest) (UndoRequest, error)
	WorkLogs(user, lower, upper string) ([]WorkLog, error)
}

type Service struct {
	//declscope:shared
	store Store
	Users []string
}

func New(store Store) Service { return Service{store: store} }

func (s Service) Archive(a Archive) (Archive, error) { return s.store.Archive(a) }

func (s Service) List(f Filter) ([]Item, error) { return s.store.List(f) }

func (s Service) ListView(mode, query string) ([]Item, error) { return s.store.ListView(mode, query) }

func (s Service) IssueIDs(query string) ([]int64, error) { return s.store.IssueIDs(query) }

func (s Service) TreeRows(kind string, id int64) ([]TreeRow, error) {
	return s.store.TreeRows(kind, id)
}

func (s Service) Undo(req UndoRequest) (UndoRequest, error) { return s.store.Undo(req) }

func (s Service) DeleteWork(t WorkTarget) (WorkTarget, error) { return s.store.DeleteWork(t) }

func (s Service) GetWork(id int64) (WorkLog, error) { return s.store.GetWork(id) }
