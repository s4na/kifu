package calendar

import (
	"fmt"
	"slices"
	"strings"
	"testing"

	"github.com/s4na/kifu/internal/recurrence"
)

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

// Compare the complete published years with the Cabinet Office calendar.
// https://www8.cao.go.jp/chosei/shukujitsu/gaiyou.html
// Append the next year when the official equinox dates are published.
func TestOfficialHolidayDates(t *testing.T) {
	for year, dates := range map[int]string{
		2026: "01-01 01-12 02-11 02-23 03-20 04-29 05-03 05-04 05-05 05-06 07-20 08-11 09-21 09-22 09-23 10-12 11-03 11-23",
		2027: "01-01 01-11 02-11 02-23 03-21 03-22 04-29 05-03 05-04 05-05 07-19 08-11 09-20 09-23 10-11 11-03 11-23",
	} {
		days, err := (Service{}).JapaneseHolidays(HolidayQuery{Year: year})
		if err != nil {
			t.Fatal(err)
		}
		var got, want []string
		for _, day := range days {
			if day.Name == "" {
				t.Errorf("missing holiday name on %s", day.Date)
			}
			got = append(got, day.Date)
		}
		for _, date := range strings.Fields(dates) {
			want = append(want, fmt.Sprintf("%d-%s", year, date))
		}
		if !slices.Equal(got, want) {
			t.Errorf("%d holidays: got %v, want %v", year, got, want)
		}
	}
}

func TestBusinessDaysAcrossJapaneseHolidays(t *testing.T) {
	for due, want := range map[string]string{
		"2026-05-01": "2026-05-07", // Golden Week and the substitute holiday.
		"2026-09-18": "2026-09-24", // The weekday between two holidays is also a holiday.
		"2026-12-31": "2027-01-04",
		"2027-03-19": "2027-03-23", // Vernal equinox on a Sunday.
		"2027-09-20": "2027-09-21", // No bridge holiday in 2027.
	} {
		got, _, err := recurrence.NextDue(due, "business", 0)
		if err != nil || got != want {
			t.Errorf("business day after %s: got %s, %v, want %s", due, got, err, want)
		}
	}
}
