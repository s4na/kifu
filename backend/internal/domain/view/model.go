package view

import "slices"

func Modes() []string { return []string{"list", "kanban", "schedule"} }

func ValidMode(mode string) bool { return slices.Contains(Modes(), mode) }
