package tools_test

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

const module = "github.com/s4na/kifu"

func write(t *testing.T, dir, name, body string) {
	t.Helper()
	file := filepath.Join(dir, name)
	if err := os.MkdirAll(filepath.Dir(file), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(file, []byte(body), 0600); err != nil {
		t.Fatal(err)
	}
}

func fixture(t *testing.T, config string) string {
	t.Helper()
	data, err := os.ReadFile(filepath.Join("..", config))
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	write(t, dir, config, string(data))
	write(t, dir, "go.mod", "module "+module+"\n\ngo 1.26.0\n")
	return dir
}

func run(t *testing.T, dir string, status int, tool string, args ...string) (string, string) {
	t.Helper()
	// go test prepends GOROOT/bin to PATH. Use exactly the tools selected
	// by lint.sh, even when a different version is installed globally.
	bin := os.Getenv("KIFU_CLEAN_GO")
	if tool == "golangci-lint" {
		bin = os.Getenv("KIFU_GOLANGCI_LINT")
	}
	if !filepath.IsAbs(bin) {
		t.Fatal("run sh backend/lint.sh to select the pinned tools")
	}
	cmd := exec.Command(bin, args...)
	cmd.Dir = dir
	cmd.Env = append(os.Environ(), "PATH="+filepath.Dir(os.Getenv("KIFU_GOLANGCI_LINT"))+string(os.PathListSeparator)+os.Getenv("PATH"), "GOWORK=off", "GOFLAGS=", "GOPROXY=off", "GOTOOLCHAIN=local")
	var stdout, stderr bytes.Buffer
	cmd.Stdout, cmd.Stderr = &stdout, &stderr
	err := cmd.Run()
	if cmd.ProcessState == nil || cmd.ProcessState.ExitCode() != status {
		t.Fatalf("%s: expected exit %d, got %v\n%s%s", tool, status, err, stdout.String(), stderr.String())
	}
	return stdout.String(), stderr.String()
}

func TestGoLintBoundaries(t *testing.T) {
	dir := fixture(t, ".golangci.yml")
	const local = module + "/internal/"
	for _, pkg := range []string{"directory", "item/store", "persistence/sqlite"} {
		write(t, dir, "internal/"+pkg+"/stub.go", "package probe\n")
	}
	// A package outside internal is outside clean-go's packageRoot.
	write(t, dir, "other/stub.go", "package other\n")
	want := map[string]string{}
	for _, c := range []struct{ file, pkg, expr, rule string }{
		{"issue/network.go", "net", "", "depguard"},
		{"issue/exec.go", "os/exec", "", "depguard"},
		{"issue/logger.go", "log/slog", "", "depguard"},
		{"issue/clock.go", "time", "time.Now()", "forbidigo"},
		{"item/domain/random.go", "math/rand", "rand.Int()", "forbidigo"},
		{"comment/clock.go", "time", "time.Now()", "forbidigo"},
		{"item/sub/deep/sql.go", "database/sql", "", "depguard"},
		{"item/web.go", "net/http", "", "depguard"},
		{"item/external.go", module + "/other", "", "depguard"},
		{"item/store/external.go", module + "/other", "", "depguard"},
		{"calendar/external.go", module + "/other", "", "depguard"},
		{"directory/external.go", module + "/other", "", "depguard"},
		{"demo/store/external.go", module + "/other", "", "depguard"},
		{"persistence/sqlite/external.go", module + "/other", "", "depguard"},
		{"item/env.go", "os", "", "depguard"},
		{"issue/service.go", local + "directory", "", "depguard"},
		{"item/domain/nested.go", local + "directory", "", "depguard"},
		{"transport/http/direct.go", local + "item/store", "", "depguard"},
		{"transport/cli/direct.go", "database/sql", "", "depguard"},
		{"transport/mcp/direct.go", local + "persistence/sqlite", "", "depguard"},
		{"transport/http/service.go", local + "item", "", ""},
	} {
		name := "internal/" + c.file
		src := fmt.Sprintf("package probe\nimport _ %q\n", c.pkg)
		line := 2
		if c.expr != "" {
			src = fmt.Sprintf("package probe\nimport %q\nfunc Probe() { _ = %s }\n", c.pkg, c.expr)
			line = 3
		}
		write(t, dir, name, src)
		if c.rule != "" {
			want[fmt.Sprintf("%s:%d", name, line)] = c.rule
		}
	}
	out, _ := run(t, dir, 0, "golangci-lint", "run", "-c", ".golangci.yml", "--issues-exit-code=0",
		"--show-stats=false", "--output.json.path=stdout", "--output.text.path=", "--max-issues-per-linter=0", "--max-same-issues=0", "./...")
	var report struct {
		Issues []struct {
			FromLinter string
			Pos        struct {
				Filename string
				Line     int
			}
		}
	}
	if err := json.Unmarshal([]byte(out), &report); err != nil {
		t.Fatal(err)
	}
	for _, issue := range report.Issues {
		at := fmt.Sprintf("%s:%d", filepath.ToSlash(issue.Pos.Filename), issue.Pos.Line)
		if want[at] != issue.FromLinter {
			t.Errorf("unexpected %s at %s", issue.FromLinter, at)
		}
		delete(want, at)
	}
	if len(want) != 0 {
		t.Errorf("missing findings: %v", want)
	}
}

func TestCleanGoBoundaries(t *testing.T) {
	dir := fixture(t, ".clean-go.json")
	write(t, dir, "cmd/probe/main.go", "package main\nfunc main() {}\n")
	// Only the empty fixture's unused permissions belong to the baseline.
	snapshot, _ := run(t, dir, 0, "clean-go", "baseline")
	write(t, dir, "baseline.json", snapshot)

	const sql = "const query = \"SELECT 1\""
	use := func(pkg string) string {
		return fmt.Sprintf("import _ %q", module+"/internal/"+pkg)
	}
	want := map[string]string{}
	for _, c := range []struct{ file, content, rule string }{
		{"persistence/sqlite/inverse.go", use("item"), "source.packages"},
		{"persistence/sqlite/conflict.go", use("concurrency"), ""},
		{"notification/other.go", use("view"), "source.packages"},
		{"demo/store/demo.go", use("item/store"), ""},
		{"demo/store/other.go", use("notification/store"), "source.packages"},
		{"item/cross.go", use("review/store"), "source.packages"},
		{"item/store/cross.go", use("review/store"), "source.packages"},
		{"search/store/cross.go", use("calendar/store"), "source.packages"},
		{"comment/store/cross.go", use("calendar/store"), "source.packages"},
		{"sprint/store/cross.go", use("notification/store"), "source.packages"},
		{"item/model.go", use("issue"), ""},
		{"item/store/calendar.go", use("calendar/store"), ""},
		{"comment/store/notify.go", use("notification/store"), ""},
		{"sprint/store/activity.go", use("activity/store"), ""},
		{"item/store/list.go", sql, ""},
		{"item/store/sub/query.go", sql, ""},
		{"item/storefront/query.go", sql, "source.sqlLayers"},
		{"item/list.go", sql, "source.sqlLayers"},
		{"transport/http/query.go", sql, "source.sqlLayers"},
		{"app/services.go", sql, "source.sqlLayers"},
		{"persistence/sqlite/db.go", sql, ""},
		{"persistence/other/db.go", sql, "source.sqlLayers"},
		{"backup/backup.go", sql, ""},
		{"backup/other.go", sql, "source.sqlLayers"},
		{"app/store_test.go", sql, ""},
		{"item/ok.go", "//declscope:shared // used by both adapters", ""},
		{"item/share.go", "//declscope:shared", "source.requireReasons"},
		{"item/share_test.go", "//declscope:shared(test)", "source.requireReasons"},
		{"item/store/ignore.go", "//declscope:ignore boundary", "source.requireReasons"},
	} {
		// Excluded files still have to respect the source policy. Keep the
		// deliberately invalid imports out of the compiler's package graph.
		name := "internal/" + c.file
		write(t, dir, name, "//go:build ignore\n\npackage probe\n"+c.content+"\n")
		if c.rule != "" {
			want[name+":4"] = c.rule
		}
	}
	// These subpackages also need registration. SQL is allowed only in
	// the store and SQLite subtrees, not in their siblings.
	want["internal/persistence/other/db.go:3"] = "source.packages"
	want["internal/item/store/sub/query.go:3"] = "source.packages"
	want["internal/item/storefront/query.go:3"] = "source.packages"

	_, findings := run(t, dir, 1, "clean-go", "check", "--baseline", "baseline.json")
	for line := range strings.Lines(findings) {
		if strings.HasPrefix(line, "baseline: ") {
			continue
		}
		file, rest, _ := strings.Cut(line, ":")
		number, _, _ := strings.Cut(rest, ":")
		at := file + ":" + number
		rule, ok := want[at]
		if !ok || !strings.Contains(line, "("+rule+")") {
			t.Errorf("unexpected finding: %s", line)
		}
		delete(want, at)
	}
	if len(want) != 0 {
		t.Errorf("missing findings: %v", want)
	}
}
