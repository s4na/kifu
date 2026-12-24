package main

import "github.com/s4na/kifu/internal/archlint"

//declscope:shared // The command and policy tests use the same package boundaries.
func policy() archlint.Policy {
	return archlint.Policy{
		Module: "github.com/s4na/kifu", Root: "internal", AllowSQL: allowSQL,
		SQLExceptions: []string{"internal/backup/backup.go"},
		Packages: map[string][]string{
			// Composition and transport have their own wiring and depguard rules.
			"app": nil, "transport/http": nil, "transport/mcp": nil, "transport/cli": nil,
			"archlint": {}, "backup": {"persistence/sqlite"}, "googleworkspace": {"directory"},
			"persistence/sqlite": {"concurrency"}, "directory/jsonfile": {"directory"},
			// Domain packages.
			"concurrency": {}, "fractional": {}, "initiative": {}, "issue": {}, "project": {}, "recurrence": {},
			// Feature packages and adapters. Every listed edge must occur in production.
			"account": {}, "activity": {}, "calendar": {"recurrence"}, "comment": {"directory"},
			"directory": {}, "icons": {}, "notification": {}, "review": {"directory"},
			"item":   {"concurrency", "directory", "initiative", "issue", "project", "recurrence", "view"},
			"search": {}, "sprint": {}, "view": {},
			"account/store":      {"account", "persistence/sqlite"},
			"activity/store":     {"activity", "persistence/sqlite"},
			"calendar/store":     {"calendar", "persistence/sqlite", "recurrence"},
			"comment/store":      {"activity", "activity/store", "comment", "notification/store", "persistence/sqlite"},
			"demo/store":         {"comment", "comment/store", "item", "item/store", "persistence/sqlite", "review", "review/store"},
			"directory/store":    {"directory", "persistence/sqlite"},
			"item/store":         {"activity", "activity/store", "calendar", "calendar/store", "directory", "fractional", "issue", "item", "notification/store", "persistence/sqlite", "view"},
			"notification/store": {"notification", "persistence/sqlite"},
			"review/store":       {"activity", "activity/store", "notification/store", "persistence/sqlite", "review"},
			"search/store":       {"persistence/sqlite", "search"},
			"sprint/store":       {"activity", "activity/store", "persistence/sqlite", "sprint"},
			"view/store":         {"persistence/sqlite", "view"},
		},
	}
}
