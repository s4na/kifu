package main

import (
	"fmt"
	"maps"
	"slices"
	"strings"
)

//go:generate go -C ../.. run ./cmd/archlint -generate

//declscope:shared // Generation and CI compare the same deterministic configuration.
func configure(config string) (string, error) {
	const begin = "        # BEGIN generated package rules\n"
	const end = "        # END generated package rules\n"
	before, rest, ok := strings.Cut(config, begin)
	_, after, found := strings.Cut(rest, end)
	if !ok || !found {
		return "", fmt.Errorf("missing generated package markers")
	}
	p := policy()
	var b strings.Builder
	b.WriteString(before + begin)
	for _, pkg := range slices.Sorted(maps.Keys(p.Packages)) {
		if p.Packages[pkg] == nil || pkg == "archlint" || pkg == "backup" || pkg == "googleworkspace" || pkg == "directory/jsonfile" {
			continue
		}
		allowed := []string{"$gostd"}
		switch pkg {
		case "calendar", "recurrence":
			allowed = append(allowed, "github.com/holiday-jp/holiday_jp-go$")
		case "directory", "demo/store":
			allowed = append(allowed, "go.yaml.in/yaml/v3$")
		case "persistence/sqlite":
			allowed = append(allowed, "github.com/mattn/go-sqlite3$")
		}
		for _, target := range p.Packages[pkg] {
			allowed = append(allowed, p.Module+"/"+p.Root+"/"+target+"$")
		}
		fmt.Fprintf(&b, "        package-%s:\n          files: [\"${config-path}/internal/%s/*.go\", \"!$test\"]\n          allow:\n            - %s\n", strings.ReplaceAll(pkg, "/", "-"), pkg, strings.Join(allowed, "\n            - "))
	}
	b.WriteString(end + after)
	return b.String(), nil
}
