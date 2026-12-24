package archlint

import (
	"fmt"
	"go/ast"
	"go/token"
	"io/fs"
	"path"
	"slices"
	"strconv"
	"strings"
)

// Policy classifies production packages under Root. A nil target list permits
// any local import (composition roots); an empty non-nil list permits none.
type Policy struct {
	Root          string
	Module        string
	Packages      map[string][]string
	SQLExceptions []string
	AllowSQL      func(string) bool
}

// Check enforces package and SQL boundaries and detects unused exceptions.
// Package names are relative to Root. SQL exceptions are relative to root FS.
func (p Policy) Check(root fs.FS) ([]string, error) {
	used := map[string]map[string]bool{}
	sql := map[string]bool{}
	findings, err := scan(root, func(name string, f *ast.File, report func(token.Pos, string)) {
		if strings.HasSuffix(name, "_test.go") {
			return
		}
		checkSQL(f, func(pos token.Pos, msg string) {
			if p.AllowSQL != nil && p.AllowSQL(name) {
				return
			}
			if slices.Contains(p.SQLExceptions, name) {
				sql[name] = true
				return
			}
			report(pos, msg)
		})
		p.checkPackage(name, f, report, used)
	})
	if err != nil {
		return nil, err
	}
	for pkg, targets := range p.Packages {
		for _, target := range targets {
			if !used[pkg][target] {
				findings = append(findings, fmt.Sprintf("unused dependency: %s -> %s", pkg, target))
			}
		}
	}
	for _, name := range p.SQLExceptions {
		if !sql[name] {
			findings = append(findings, "unused SQL exception: "+name)
		}
	}
	slices.Sort(findings)
	return findings, nil
}

func (p Policy) checkPackage(name string, f *ast.File, report func(token.Pos, string), used map[string]map[string]bool) {
	rel, ok := strings.CutPrefix(name, p.Root+"/")
	if !ok {
		return
	}
	pkg := path.Dir(rel)
	allowed, ok := p.Packages[pkg]
	if !ok {
		report(f.Package, "unclassified package: "+pkg)
		return
	}
	if allowed == nil {
		return
	}
	if used[pkg] == nil {
		used[pkg] = map[string]bool{}
	}
	for _, spec := range f.Imports {
		value, _ := strconv.Unquote(spec.Path.Value)
		target, local := strings.CutPrefix(value, p.Module+"/"+p.Root+"/")
		if !local {
			continue
		}
		if !slices.Contains(allowed, target) {
			report(spec.Pos(), "unexpected dependency: "+pkg+" -> "+target)
		}
		used[pkg][target] = true
	}
}
