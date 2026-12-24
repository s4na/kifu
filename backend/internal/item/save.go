package item

type EditStore interface {
	SaveWithChild(i Item, child *Item, users []string) (Item, error)
	Archive(a Archive) (Archive, error)
	CheckTodo(c TodoCheck) (TodoCheck, error)
	Undo(req UndoRequest) (UndoRequest, error)
}

func (s Service) Save(i Item) (Item, error) {
	return s.stores.Edit.SaveWithChild(i, nil, s.Users)
}

type TodoExtraction struct {
	Parent  Item   `json:"parent"`
	Title   string `json:"title"`
	Indexes []int  `json:"indexes"`
}

func (s Service) ExtractTodos(req TodoExtraction) (Item, error) {
	parent := req.Parent
	if parent.Kind != "issue" || len(req.Indexes) == 0 {
		return Item{}, ErrInvalid
	}
	selected := make([]bool, len(parent.Todos))
	for _, index := range req.Indexes {
		if index < 0 || index >= len(selected) || selected[index] {
			return Item{}, ErrInvalid
		}
		selected[index] = true
	}
	child := Item{Kind: "issue", Title: req.Title, Status: "todo"}
	parent.Todos = nil
	for n, todo := range req.Parent.Todos {
		if selected[n] {
			child.Todos = append(child.Todos, todo)
		} else {
			parent.Todos = append(parent.Todos, todo)
		}
	}
	return s.stores.Edit.SaveWithChild(parent, &child, s.Users)
}
