package item

type IssueUpdated struct {
	EnteredArchive bool     `json:"entered_archive,omitempty"`
	Action         string   `json:"action"`
	Source         string   `json:"source"`
	Fields         []string `json:"fields,omitempty"`
	FromStatus     string   `json:"from_status,omitempty"`
	ToStatus       string   `json:"to_status,omitempty"`
	Issue          Item     `json:"issue"`
}
