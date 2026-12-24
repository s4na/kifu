package store

import "github.com/s4na/kifu/internal/review"

// Keep large HTML documents out of the workspace's badge refresh.
func (s Repository) Counts() ([]review.PendingCount, error) {
	rows, err := s.DB.Query("SELECT issue_id,count(*) FROM reviews WHERE answered_at IS NULL GROUP BY issue_id")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	counts := []review.PendingCount{}
	for rows.Next() {
		var c review.PendingCount
		if err := rows.Scan(&c.IssueID, &c.Count); err != nil {
			return nil, err
		}
		counts = append(counts, c)
	}
	return counts, rows.Err()
}
