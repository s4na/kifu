package item

import "testing"

func TestParentKinds(t *testing.T) {
	for _, child := range []string{"initiative", "project", "issue", "view"} {
		for _, parent := range []string{"initiative", "project", "issue", "view"} {
			want := child == "project" && parent == "initiative" || child == "issue" && (parent == "issue" || parent == "project")
			if AllowsParent(child, parent) != want {
				t.Errorf("unexpected parent rule for %s under %s", child, parent)
			}
		}
	}
}
