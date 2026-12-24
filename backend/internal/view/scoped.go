package view

// Scoped views store filters separately from shared items. A missing TeamID means
// the current user's private view. Neither owner nor membership comes from JSON.
type ScopedView struct {
	ID      int64  `json:"id"`
	Version int64  `json:"version"`
	TeamID  string `json:"team_id,omitempty"`
	Title   string `json:"title"`
	Mode    string `json:"mode"`
	Query   string `json:"query"`
}

type ScopedFilter struct{}

type ScopedVersion struct {
	ID      int64  `json:"id"`
	Version int64  `json:"version"`
	TeamID  string `json:"team_id,omitempty"`
}
