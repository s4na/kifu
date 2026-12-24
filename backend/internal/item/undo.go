package item

import (
	"encoding/json"
	"errors"
	"strconv"
	"strings"
	"time"
)

type UndoRequest struct {
	ID int64 `json:"id"`
}

func (s Service) Undo(req UndoRequest) (UndoRequest, error) {
	if req.ID <= 0 {
		return req, ErrUndoUnavailable
	}
	return s.stores.Edit.Undo(req)
}

var ErrUndoUnavailable = errors.New("この変更は取り消せません。履歴を更新してください")

// UndoPlan describes a reversal of the latest version of an item.
type UndoPlan struct {
	Item                        Item
	ArchiveOnly, EnteredArchive bool
	Position                    *int
	FromStatus, ToStatus        string
}

func PrepareUndo(i Item, action string, old map[string]string, now time.Time) (UndoPlan, error) {
	switch action {
	case "create", "archive", "restore":
		i.Archived, i.ArchiveReason = old["archived_at"], old["archive_reason"]
		if action == "create" {
			i.Archived = now.UTC().Format(time.RFC3339Nano)
		}
		return UndoPlan{Item: i, ArchiveOnly: true, EnteredArchive: action != "archive"}, nil
	}
	from := i.Status
	var err error
	i.Title, i.Status, i.Due, i.Mode, i.Query, i.Body = old["title"], old["status"], old["due"], old["mode"], old["query"], old["body"]
	i.Recurrence = old["recurrence"]
	i.ResumeDate = old["resume_date"]
	i.ReleaseDate = old["release_date"]
	if raw := old["related_urls"]; raw != "" {
		if err := json.Unmarshal([]byte(raw), &i.RelatedURLs); err != nil {
			return UndoPlan{}, err
		}
	}
	i.PlannedStart, i.PlannedEnd = old["planned_start"], old["planned_end"]
	i.Parent, err = strconv.ParseInt(old["parent_id"], 10, 64)
	if err != nil {
		return UndoPlan{}, err
	}
	if raw := old["assignments"]; raw != "" {
		if err := json.Unmarshal([]byte(raw), &i.Assignments); err != nil {
			return UndoPlan{}, err
		}
	}
	i.Tags = strings.Fields(old["tags"])
	if err := json.Unmarshal([]byte(old["todos"]), &i.Todos); err != nil {
		return UndoPlan{}, err
	}

	i.CompletedAt = old["completed_at"]
	plan := UndoPlan{Item: i}
	if i.Status != from {
		plan.FromStatus, plan.ToStatus = from, i.Status
	}
	if pos := old["position"]; pos != "" {
		index, err := strconv.Atoi(pos)
		if err != nil || index < 0 {
			return UndoPlan{}, ErrUndoUnavailable
		}
		plan.Position = &index
	}
	return plan, nil
}
