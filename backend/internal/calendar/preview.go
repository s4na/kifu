package calendar

type PreviewRequest struct {
	ID         int64  `json:"id,omitempty"`
	Due        string `json:"due"`
	Recurrence string `json:"recurrence"`
}

type Preview struct {
	Dates   []string `json:"dates"`
	Warning string   `json:"warning,omitempty"`
}

func (s Service) PreviewRecurrence(req PreviewRequest) (Preview, error) {
	out := Preview{Dates: []string{}}
	dates, err := s.store.Upcoming(req, 5)
	if err != nil {
		if len(dates) == 0 {
			return out, err
		}
		out.Warning = err.Error()
	}
	for _, d := range dates {
		out.Dates = append(out.Dates, d.Due)
	}
	return out, nil
}
