package item

type UndoRequest struct {
	ID int64 `json:"id"`
}

func (s Service) Undo(req UndoRequest) (UndoRequest, error) { return s.stores.Edit.Undo(req) }
