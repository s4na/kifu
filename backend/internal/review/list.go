package review

import (
	"encoding/json"
	"errors"
)

type ReviewFilter struct {
	Query   string `json:"query,omitempty" jsonschema:"Space separated keywords, platform:github, path:owner/repo, state:answered, answered:YYYY-MM (UTC). Searches default to all states."`
	ID      int64  `json:"id,omitempty"`
	IssueID int64  `json:"issue_id,omitempty"`
	State   string `json:"state,omitempty" jsonschema:"pending (default), answered or all"`
}

type ReviewList struct {
	Reviews []Review `json:"reviews"`
}

func (s Service) List(filter ReviewFilter) (ReviewList, error) {
	f, err := parseSearch(filter)
	if err != nil {
		return ReviewList{}, err
	}
	if f.ID < 0 || f.IssueID < 0 {
		return ReviewList{}, errors.New("確認事項の ID または絞り込み条件を確認してください")
	}
	result := ReviewList{Reviews: []Review{}}
	query := `SELECT id,issue_id,coalesce(previous_id,0),platform,path,question,body,format,kind,options,
 created_at,answer,reason,coalesce(answered_at,''),coalesce((SELECT child.id FROM reviews child WHERE child.previous_id=reviews.id),0) FROM reviews WHERE 1=1`
	var args []any
	if f.ID != 0 {
		query += " AND id=?"
		args = append(args, f.ID)
	}
	if f.IssueID != 0 {
		query += " AND issue_id=?"
		args = append(args, f.IssueID)
	}
	if f.Platform != "" {
		query += " AND platform=?"
		args = append(args, f.Platform)
	}
	if f.Path != "" {
		query += " AND (lower(path)=lower(?) OR instr(lower(path),lower(?)||'/')=1)"
		args = append(args, f.Path, f.Path)
	}
	if f.Answered != "" {
		query += " AND substr(answered_at,1,7)=?"
		args = append(args, f.Answered)
	}
	for _, term := range f.Terms {
		query += ` AND instr(lower(question||char(10)||body||char(10)||answer||char(10)||reason||
 char(10)||platform||char(10)||path||char(10)||
 CASE WHEN kind='approval' AND answer='approve' THEN '承認'
 WHEN kind='approval' AND answer='return' THEN '差し戻し' ELSE '' END),lower(?))>0`
		args = append(args, term)
	}
	switch f.State {
	case "pending":
		query += " AND answered_at IS NULL ORDER BY id"
	case "answered":
		query += " AND answered_at IS NOT NULL ORDER BY answered_at DESC,id DESC"
	default:
		query += " ORDER BY id DESC"
	}
	rows, err := s.DB.Query(query, args...)
	if err != nil {
		return result, err
	}
	defer rows.Close()
	for rows.Next() {
		var r Review
		var options []byte
		if err := rows.Scan(&r.ID, &r.IssueID, &r.PreviousID, &r.Platform, &r.Path, &r.Question, &r.Body, &r.Format, &r.Kind, &options, &r.CreatedAt, &r.Answer, &r.Reason, &r.AnsweredAt, &r.NextID); err != nil {
			return result, err
		}
		if err := json.Unmarshal(options, &r.Options); err != nil {
			return result, err
		}
		result.Reviews = append(result.Reviews, r)
	}
	return result, rows.Err()
}
