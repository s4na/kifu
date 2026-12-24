package review

import "errors"

func (s Service) List(filter ReviewFilter) (ReviewList, error) {
	f, err := parseSearch(filter)
	if err != nil {
		return ReviewList{}, err
	}
	if f.ID < 0 || f.IssueID < 0 {
		return ReviewList{}, errors.New("確認事項の ID または絞り込み条件を確認してください")
	}
	return s.store.List(f)
}
