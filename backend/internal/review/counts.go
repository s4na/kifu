package review

type PendingCount struct {
	IssueID int64 `json:"issue_id"`
	Count   int   `json:"count"`
}

// Keep large HTML documents out of the workspace's badge refresh.
func (s Service) Counts() ([]PendingCount, error) {
	rows, err := s.DB.Query("SELECT issue_id,count(*) FROM reviews WHERE answered_at IS NULL GROUP BY issue_id")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	counts := []PendingCount{}
	for rows.Next() {
		var c PendingCount
		if err := rows.Scan(&c.IssueID, &c.Count); err != nil {
			return nil, err
		}
		counts = append(counts, c)
	}
	return counts, rows.Err()
}
