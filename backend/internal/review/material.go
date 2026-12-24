package review

import (
	"encoding/json"
	"errors"
	"strings"
)

// Reject unsupported envelopes at every entry point. Only the client interprets
// component properties; these records cannot specify an answer or an action.
//
//declscope:shared // Review operations enforce the same material constraints.
func validateMaterial(body string) error {
	if len(body) > 64<<10 || strings.TrimSpace(body) == "" {
		return errors.New("対話型の資料は空にせず64 KiB以内で指定してください")
	}
	count := 0
	for line := range strings.SplitSeq(body, "\n") {
		if strings.TrimSpace(line) == "" {
			continue
		}
		count++
		var b struct{ Type string }
		if count > 64 || json.Unmarshal([]byte(line), &b) != nil {
			return errors.New("対話型の資料は1行1部品のJSONで64件まで指定してください")
		}
		switch b.Type {
		case "heading", "text", "choice", "input", "slider", "metric", "table", "matrix", "checklist", "diff":
		default:
			return errors.New("対話型の資料に使えない部品があります")
		}
	}
	return nil
}
