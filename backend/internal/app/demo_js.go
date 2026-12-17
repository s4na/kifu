package app

import (
	"regexp"
	"time"
)

// Anchor the sample timeline once, when the browser creates a new workspace.
// Subsequent visits must keep the saved deadlines, even on a different day.
func (s Services) StartBrowserDemo() error {
	const format = time.DateOnly
	anchor, _ := time.Parse(format, "2026-12-17")
	today, _ := time.Parse(format, time.Now().Format(format))
	dates := regexp.MustCompile(`(?m)^(?:created_at|    (?:planned_start|planned_end|due|release_date|completed_at|archived)): "?[0-9]{4}-[0-9]{2}-[0-9]{2}`)
	data := dates.ReplaceAllFunc(demoYAML, func(line []byte) []byte {
		index := len(line) - len(format)
		date, err := time.Parse(format, string(line[index:]))
		if err != nil {
			return line
		}
		return []byte(string(line[:index]) + today.Add(date.Sub(anchor)).Format(format))
	})
	return s.loadDemo(data, true)
}
