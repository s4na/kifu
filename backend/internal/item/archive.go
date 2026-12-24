package item

type Archive struct {
	Reason   string `json:"reason,omitempty"`
	ID       int64  `json:"id"`
	Archived bool   `json:"archived"`
}

func (s Service) Archive(a Archive) (Archive, error) { return s.stores.Edit.Archive(a) }
