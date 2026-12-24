package item

type Archive struct {
	Reason   string `json:"reason,omitempty"`
	ID       int64  `json:"id"`
	Archived bool   `json:"archived"`
}
