package item

type OrderStore interface {
	Reorder(m Reorder) (Reorder, error)
}

// Unmoved items have a deterministic, non-zero-terminated fractional key.
// No records need to be created when an item or a view is added.
type Reorder struct {
	Scope  string `json:"scope"`
	ID     int64  `json:"id"`
	Target int64  `json:"target"`
	After  bool   `json:"after"`
}

func (s Service) Reorder(m Reorder) (Reorder, error) {
	if m.ID <= 0 || m.Target <= 0 || m.ID == m.Target {
		return m, ErrInvalid
	}

	return s.stores.Order.Reorder(m)
}
