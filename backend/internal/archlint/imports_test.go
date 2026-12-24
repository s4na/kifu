package archlint

import "testing"

func TestImportResults(t *testing.T) {
	cases := []ImportCase{{File: "a.go", Import: "os", Denied: true}, {File: "b.go", Import: "fmt"}}
	const blocked = `{"Issues":[{"FromLinter":"depguard","Pos":{"Filename":"a.go","Line":2}}]}`
	if err := compare([]byte(blocked), cases); err != nil {
		t.Fatal(err)
	}
	for _, bad := range []string{
		"{", `{"Issues":[]}`,
		`{"Issues":[{"FromLinter":"typecheck","Pos":{"Filename":"a.go","Line":2}}]}`,
		`{"Issues":[{"FromLinter":"depguard","Pos":{"Filename":"a.go","Line":2}},{"FromLinter":"depguard","Pos":{"Filename":"b.go","Line":2}}]}`,
	} {
		if err := compare([]byte(bad), cases); err == nil {
			t.Fatalf("accepted %s", bad)
		}
	}
}
