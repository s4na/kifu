package calendar

import "testing"

func TestJapaneseHolidays(t *testing.T) {
	var s Service
	days, err := s.JapaneseHolidays(HolidayQuery{Year: 2026})
	if err != nil {
		t.Fatal(err)
	}
	names := map[string]string{}
	for _, day := range days {
		names[day.Date] = day.Name
	}
	if names["2026-01-01"] != "元日" || names["2026-05-06"] == "" || names["2026-05-07"] != "" {
		t.Fatal(names)
	}
	if _, err := s.JapaneseHolidays(HolidayQuery{Year: 2051}); err == nil {
		t.Fatal("unsupported year")
	}
}
