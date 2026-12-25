// Package archlint checks Go source and tests depguard policies.
package archlint

import (
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"path"
	"regexp"
	"strconv"
	"strings"
	"unicode"
)

//declscope:shared // Both public checks share file selection, parsing and directive diagnostics.
func scan(root fs.FS, inspect func(string, *ast.File, func(token.Pos, string))) ([]string, error) {
	var findings []string
	err := fs.WalkDir(root, ".", func(name string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			if name != "." && (strings.HasPrefix(d.Name(), ".") || d.Name() == "vendor" || d.Name() == "dist" || d.Name() == "node_modules") {
				return fs.SkipDir
			}
			return nil
		}
		if path.Ext(name) != ".go" || !d.Type().IsRegular() {
			return nil
		}
		src, err := fs.ReadFile(root, name)
		if err != nil {
			return err
		}
		set := token.NewFileSet()
		f, err := parser.ParseFile(set, name, src, parser.ParseComments|parser.SkipObjectResolution)
		if err != nil {
			return err
		}
		report := func(pos token.Pos, msg string) {
			findings = append(findings, fmt.Sprintf("%s: %s", set.PositionFor(pos, false), msg))
		}
		for _, group := range f.Comments {
			for _, comment := range group.List {
				if missingReason(comment.Text) {
					report(comment.Pos(), "add a reason after // for this declscope directive")
				}
			}
		}
		inspect(name, f, report)
		return nil
	})
	return findings, err
}

func missingReason(comment string) bool {
	directive, ok := strings.CutPrefix(comment, "//declscope:")
	if !ok {
		return false
	}
	head, reason, _ := strings.Cut(directive, "//")
	fields := strings.Fields(head)
	if len(fields) == 0 || (fields[0] != "shared" && fields[0] != "shared(test)" && fields[0] != "ignore") {
		return false
	}
	return strings.IndexFunc(reason, unicode.IsLetter) < 0
}

// Recognize common statement prefixes, including leading SQL comments.
var statement = regexp.MustCompile(`(?is)^\s*(?:(?:--[^\n]*\n|/\*.*?\*/)\s*)*(?:` +
	`select\s+(?:.+?\bfrom\b|[0-9*?'":@]|\w+\s*\(|null\b|true\b|false\b)` +
	`|with\s+.+?\b(?:select|update|insert|delete)\b` +
	`|(?:insert(?:\s+or\s+\w+)?|replace)\s+into\b|update\s+.+?\s+set\b|delete\s+from\b` +
	`|(?:create|alter|drop)\s+(?:(?:temp|temporary|unique|virtual)\s+)*(?:table|index|view|trigger)\b` +
	`|pragma\s+\w|vacuum\b)`)

//declscope:shared // Policy tracks SQL exceptions using the same source matcher.
func checkSQL(f *ast.File, report func(token.Pos, string)) {
	tags := map[*ast.BasicLit]bool{}
	ast.Inspect(f, func(n ast.Node) bool {
		switch v := n.(type) {
		case *ast.Field:
			tags[v.Tag] = true
			return true
		case *ast.ImportSpec:
			return false
		case *ast.BasicLit:
			if tags[v] {
				return false
			}
		case *ast.BinaryExpr:
			if v.Op != token.ADD {
				return true
			}
		default:
			return true
		}
		var b strings.Builder
		if !literal(&b, n.(ast.Expr)) {
			return true
		}
		if statement.MatchString(b.String()) {
			report(n.Pos(), "SQL statement outside an allowed file")
		}
		return false
	})
}

func literal(b *strings.Builder, e ast.Expr) bool {
	switch v := e.(type) {
	case *ast.ParenExpr:
		return literal(b, v.X)
	case *ast.BinaryExpr:
		return v.Op == token.ADD && literal(b, v.X) && literal(b, v.Y)
	case *ast.BasicLit:
		if v.Kind == token.STRING {
			s, err := strconv.Unquote(v.Value)
			b.WriteString(s)
			return err == nil
		}
	}
	return false
}
