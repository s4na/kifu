package app

import (
	"path/filepath"
	"slices"
	"testing"

	"github.com/s4na/kifu/internal/item"
)

func TestBrowseAcrossPages(t *testing.T) {
	db, err := openTest(filepath.Join(t.TempDir(), "pages.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	_, err = db.DB.Exec(`INSERT INTO items(id,kind,title,parent_id,status,body,due,mode,query,todos,assignments,board_order) VALUES
 (1,'issue','作業10',0,'todo','本文','2026-12-11','','','[{"title":"準備","done":false}]','[{"user":"ＸＸＸ　ＸＸ","actual_hours":1.5},{"user":"Ｘ　ＸＸ","actual_hours":2}]',null),
 (2,'issue','作業2',0,'done','','','','','[]','[]',null),
 (3,'issue','子',1,'todo','','','','','[]','[]',2),
 (4,'issue','作業3',0,'todo','','2026-12-02','','','[{"title":"準備","done":true}]','[{"user":"ＸＸＸ　ＸＸ","actual_hours":3}]',1),
 (5,'issue','孫',3,'todo','','','','','[]','[]',null),
 (6,'issue','過去',0,'todo','','','','','[]','[]',null);
 UPDATE items SET release_date='2026-12-21' WHERE id IN (2,3,6);
 UPDATE items SET resume_date='2026-12-21' WHERE id=5;
 UPDATE items SET archived_at='2026-12-10' WHERE id=6;
 INSERT INTO issue_tags VALUES(1,'b'),(4,'a');`)
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		sort string
		desc bool
		want []int64
	}{
		{"", false, []int64{1, 3, 5, 2, 4}},
		{"id", true, []int64{4, 2, 1, 3, 5}},
		{"title", false, []int64{2, 4, 1, 3, 5}},
		{"status", true, []int64{2, 1, 3, 5, 4}},
		{"todos", true, []int64{4, 1, 3, 5, 2}},
		{"due", true, []int64{1, 3, 5, 4, 2}},
		{"tags", false, []int64{4, 1, 3, 5, 2}},
		{"assignments", false, []int64{4, 1, 3, 5, 2}},
		{"hours", true, []int64{1, 3, 5, 4, 2}},
	} {
		var got []int64
		for offset := 0; offset < len(tc.want); offset += 2 {
			page, err := db.Items.Browse(t.Context(), item.Browse{Mode: "list", Limit: 2, Offset: offset, Sort: tc.sort, Desc: tc.desc})
			if err != nil {
				t.Fatal(tc.sort, err)
			}
			for _, row := range page.Items {
				if row.Body != "" || len(row.RelatedURLs) != 0 {
					t.Fatal("details in page", row.ID)
				}
				got = append(got, row.ID)
			}
			var next int64
			if offset+2 < len(tc.want) {
				next = tc.want[offset+2]
			}
			if page.Next != next {
				t.Errorf("%q offset %d: next %d, want %d", tc.sort, offset, page.Next, next)
			}
		}
		if !slices.Equal(got, tc.want) {
			t.Errorf("%q: got %v want %v", tc.sort, got, tc.want)
		}
	}
	for _, tc := range []struct {
		b    item.Browse
		want []int64
		next int64
	}{
		{item.Browse{Mode: "kanban", Status: "todo", Limit: 2}, []int64{4, 3}, 1},
		{item.Browse{Mode: "kanban", Status: "todo", Limit: 2, Offset: 2}, []int64{1, 5}, 0},
		{item.Browse{Mode: "kanban", Status: "done", Query: "status:todo"}, nil, 0},
		{item.Browse{Mode: "list", Query: "archived:true"}, []int64{6}, 0},
		{item.Browse{Mode: "schedule"}, []int64{2, 3}, 0},
		{item.Browse{Mode: "schedule", Query: "under:1"}, []int64{3}, 0},
		{item.Browse{Mode: "list", Query: "孫"}, []int64{5}, 0},
		{item.Browse{Mode: "list", Query: "under:1"}, []int64{3, 5}, 0},
	} {
		page, err := db.Items.Browse(t.Context(), tc.b)
		var got []int64
		for _, i := range page.Items {
			got = append(got, i.ID)
		}
		if err != nil || !slices.Equal(got, tc.want) || page.Next != tc.next {
			t.Errorf("%+v: got %v next=%d err=%v", tc.b, got, page.Next, err)
		}
	}

	if _, err := db.Items.Reorder(item.Reorder{Scope: "issues", ID: 4, Target: 1}); err != nil {
		t.Fatal(err)
	}
	page, err := db.Items.Browse(t.Context(), item.Browse{Mode: "dashboard", Query: "archived:all", Limit: 2})
	if err != nil {
		t.Fatal(err)
	}
	var ids []int64
	for _, row := range page.Items {
		ids = append(ids, row.ID)
	}
	if !slices.Equal(ids, []int64{4, 1, 3, 5, 2}) || page.Next != 0 {
		t.Fatalf("dashboard should follow the full issue list including children: %v next=%d", ids, page.Next)
	}
}
