package issue

type Repository interface {
	WriteBoard(func(BoardWriter) error) error
	UpdateTodo(TodoCheck) (int64, error)
}

type BoardWriter interface {
	IssueState(id int64) (State, error)
	Column(status string, exclude int64) ([]int64, error)
	SetPosition(move Move, completed string, order []int64) (int64, error)
}
