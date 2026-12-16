package sqlite

import (
	"path/filepath"
	"slices"
	"testing"

	"github.com/s4na/kifu/internal/domain/activity"
	"github.com/s4na/kifu/internal/domain/item"
)

func TestReleaseAndRelatedURLs(t *testing.T) {
	db, err := openTest(filepath.Join(t.TempDir(), "work.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err := db.Configure("test", nil); err != nil {
		t.Fatal(err)
	}
	for _, raw := range []string{"javascript:alert(1)", "file:///tmp", "https://", "https://name@example.org", "https://example.org/path with space"} {
		if _, err := db.Items.Save(item.Item{Kind: "issue", Title: "本棚", RelatedURLs: []string{raw}}); err == nil {
			t.Fatalf("accepted %s", raw)
		}
	}
	for _, i := range []item.Item{
		{Kind: "project", Title: "本棚", ResumeDate: "2027-02-03"},
		{Kind: "issue", Title: "本棚", ResumeDate: "2027-02-29"},
		{Kind: "project", Title: "本棚", ReleaseDate: "2027-01-02"},
		{Kind: "issue", Title: "本棚", ReleaseDate: "2027-02-29"},
		{Kind: "initiative", Title: "本棚", RelatedURLs: []string{"https://example.org"}},
	} {
		if _, err := db.Items.Save(i); err == nil {
			t.Fatalf("accepted %+v", i)
		}
	}
	links := []string{"https://example.org/a?x=2#b", "http://example.org/資料"}
	i, err := db.Items.Save(item.Item{Kind: "issue", Title: "本棚", ReleaseDate: "2027-02-03", ResumeDate: "2027-02-01", RelatedURLs: links})
	if err != nil {
		t.Fatal(err)
	}
	check := func(date, resume string, urls []string) {
		t.Helper()
		got, err := db.Items.Get("issue", i.ID)
		if err != nil || got.ResumeDate != resume || got.ReleaseDate != date || !slices.Equal(got.RelatedURLs, urls) {
			t.Fatal(got, err)
		}
	}
	check("2027-02-03", "2027-02-01", links)
	i.ResumeDate = ""
	i.ReleaseDate = ""
	i.RelatedURLs = []string{}
	if _, err := db.Items.Save(i); err != nil {
		t.Fatal(err)
	}
	check("", "", nil)
	events, err := db.Activity.List(activity.ActivityFilter{ItemID: i.ID})
	if err != nil || len(events.Activities) == 0 || !slices.Equal(events.Activities[0].Fields, []string{"related_urls", "release_date", "resume_date"}) {
		t.Fatal(events, err)
	}
	if _, err := db.Activity.Undo(activity.UndoRequest{ID: events.Activities[0].ID}); err != nil {
		t.Fatal(err)
	}
	check("2027-02-03", "2027-02-01", links)
}
