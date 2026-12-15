package view

func ValidMode(mode string) bool {
	switch mode {
	case "list", "kanban", "schedule":
		return true
	}
	return false
}
