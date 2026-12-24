package archlint

import (
	"encoding/json"
	"fmt"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
)

// ImportCase describes one synthetic source file and its expected lint result.
// File must be a unique module-relative Go filename.
type ImportCase struct {
	File       string
	Import     string
	Denied     bool
	Expression string // Optional Go expression to check with forbidigo.
}

// CheckImports runs the specified golangci-lint command against a disposable
// module. Internal imports get empty stub packages to avoid loading project code.
func CheckImports(command []string, module string, config []byte, cases []ImportCase) error {
	if len(command) == 0 || len(cases) == 0 {
		return fmt.Errorf("missing command or import cases")
	}
	dir, err := os.MkdirTemp("", "archlint-*")
	if err != nil {
		return err
	}
	defer os.RemoveAll(dir)
	files := map[string]string{".golangci.yml": string(config), "go.mod": "module " + module + "\n\ngo 1.22\n"}
	for index, c := range cases {
		if !fs.ValidPath(c.File) || !filepath.IsLocal(c.File) || filepath.Ext(c.File) != ".go" || files[c.File] != "" {
			return fmt.Errorf("invalid or duplicate case %q", c.File)
		}
		files[c.File] = "package probe\nimport _ " + strconv.Quote(c.Import) + "\n"
		if c.Expression != "" {
			files[c.File] = "package probe\nimport " + strconv.Quote(c.Import) + "\nfunc Probe" + strconv.Itoa(index) + "(){_ = " + c.Expression + "}\n"
		}
		if pkg, ok := strings.CutPrefix(c.Import, module+"/"); ok {
			if !fs.ValidPath(pkg) || !filepath.IsLocal(pkg) {
				return fmt.Errorf("invalid import %q", c.Import)
			}
			files[pkg+"/stub.go"] = "package probe\n"
		}
	}
	for name, src := range files {
		p := filepath.Join(dir, name)
		if err := os.MkdirAll(filepath.Dir(p), 0700); err != nil {
			return err
		}
		if err := os.WriteFile(p, []byte(src), 0600); err != nil {
			return err
		}
	}
	args := append([]string{}, command[1:]...)
	args = append(args, "run", "--config=.golangci.yml", "--issues-exit-code=0",
		"--max-issues-per-linter=0", "--max-same-issues=0",
		"--output.json.path=report.json", "./...")
	cmd := exec.Command(command[0], args...)
	cmd.Dir = dir
	cmd.Env = append(os.Environ(), "GOWORK=off")
	if out, err := cmd.CombinedOutput(); err != nil {
		return fmt.Errorf("depguard: %w\n%s", err, out)
	}
	data, err := os.ReadFile(filepath.Join(dir, "report.json"))
	if err != nil {
		return err
	}
	return compare(data, cases)
}

func compare(data []byte, cases []ImportCase) error {
	var report struct {
		Issues []struct {
			FromLinter string
			Text       string
			Pos        struct {
				Filename string
				Line     int
			}
		}
	}
	if err := json.Unmarshal(data, &report); err != nil {
		return err
	}
	denied := map[string]bool{}
	expected := map[string]bool{}
	for _, c := range cases {
		expected[c.File] = c.Expression != ""
	}
	for _, issue := range report.Issues {
		name := filepath.ToSlash(issue.Pos.Filename)
		linter, line := "depguard", 2
		if expected[name] {
			linter, line = "forbidigo", 3
		}
		if issue.FromLinter != linter || issue.Pos.Line != line {
			return fmt.Errorf("unexpected diagnostic: %s", issue.Text)
		}
		denied[name] = true
	}
	for _, c := range cases {
		if denied[c.File] != c.Denied {
			return fmt.Errorf("%s: import %q: expected denied=%t", c.File, c.Import, c.Denied)
		}
		delete(denied, c.File)
	}
	if len(denied) > 0 {
		return fmt.Errorf("unexpected lint findings: %v", denied)
	}
	return nil
}
