package item

import (
	"database/sql"
	"encoding/json"
	"errors"
	"strings"

	"github.com/s4na/kifu/internal/view"
)

type Filter struct {
	Kind  string `json:"kind,omitempty"`
	ID    int64  `json:"id,omitempty"`
	Query string `json:"query,omitempty" jsonschema:"Space separated title terms, status:todo, tag:design, assignee:ID, memberof:ID, under:ID, due:YYYY-MM-DD, archived:true or archived:all. Default active."`
}

func (s Service) List(f Filter) ([]Item, error) { return s.list(search(f)) }

// Get also finds archived items, but never treats a missing ID as a list request.
func (s Service) Get(kind string, id int64) (Item, error) {
	if id <= 0 {
		return Item{}, ErrInvalid
	}
	rows, err := s.List(Filter{Kind: kind, ID: id, Query: "archived:all"})
	if err != nil {
		return Item{}, err
	}
	if len(rows) != 1 {
		return Item{}, errors.New("指定した種類と ID の項目が見つかりません")
	}
	return rows[0], nil
}

func (s Service) ListView(mode, query string) ([]Item, error) {
	return s.list(viewSearch(mode, query))
}

func (s Service) list(q listQuery) ([]Item, error) {
	where, args := s.predicates(q)
	details := "body,related_urls"
	if q.Summary {
		// Keep the scan order without reading either detail column.
		details = "'',''"
	}
	rows, err := s.DB.Query("SELECT "+details+","+summaryColumns+" FROM items"+where+" ORDER BY id", args...)
	if err != nil {
		return nil, err
	}
	return readItems(rows, q)
}

const summaryColumns = `recurrence,resume_date,release_date,assignments,planned_start,planned_end,todos,coalesce(board_order,0),id,version,kind,title,parent_id,status,due,mode,query,coalesce(archived_at,''),
 archive_reason, (SELECT json_group_array(json_object('user',user,'actual_hours',minutes/60.0))
 FROM (SELECT user,sum(minutes) minutes FROM work_logs WHERE issue_id=items.id GROUP BY user)),
 coalesce(updated_at,''),coalesce(created_at,''),coalesce(completed_at,''),
 coalesce((SELECT group_concat(tag,' ') FROM issue_tags WHERE issue_id=items.id),'')`

func readItems(rows *sql.Rows, q listQuery) ([]Item, error) {
	defer rows.Close()
	out := []Item{}
	for rows.Next() {
		var i Item
		var logged, links, assignments, tags, todos string
		// Summary queries use the two detail slots for the project name and an empty URL list.
		text := &i.Body
		if q.Summary {
			text = &i.ProjectTitle
		}
		if err := rows.Scan(text, &links, &i.Recurrence, &i.ResumeDate, &i.ReleaseDate, &assignments, &i.PlannedStart, &i.PlannedEnd, &todos, &i.BoardOrder, &i.ID, &i.Version, &i.Kind, &i.Title, &i.Parent, &i.Status, &i.Due, &i.Mode, &i.Query, &i.Archived, &i.ArchiveReason, &logged, &i.UpdatedAt, &i.CreatedAt, &i.CompletedAt, &tags); err != nil {
			return nil, err
		}
		i.Query = view.CleanQuery(i.Query)
		if !q.MatchesTitle(i.Title) {
			continue
		}
		if !q.Summary {
			if err := json.Unmarshal([]byte(links), &i.RelatedURLs); err != nil {
				return nil, err
			}
		}
		if err := json.Unmarshal([]byte(assignments), &i.Assignments); err != nil {
			return nil, err
		}
		if err := json.Unmarshal([]byte(todos), &i.Todos); err != nil {
			return nil, err
		}
		i.Tags = strings.Fields(tags)
		if err := json.Unmarshal([]byte(logged), &i.Effort); err != nil {
			return nil, err
		}
		seen := map[string]bool{}
		for _, r := range i.Effort {
			seen[r.User] = true
		}
		for _, r := range i.Assignments {
			if !seen[r.User] {
				i.Effort = append(i.Effort, r)
			}
		}
		out = append(out, i)
	}
	return out, rows.Err()
}
