package main

import "testing"

func TestSQLPolicy(t *testing.T) {
	for name, want := range map[string]bool{
		"internal/item/store/list.go":       true,
		"internal/item/store/sub/query.go":  true,
		"internal/item/list.go":             false,
		"internal/item/storefront/query.go": false,
		"internal/transport/http/list.go":   false,
		"internal/app/services.go":          false,
		"internal/app/new.go":               false,
		"internal/persistence/sqlite/db.go": true,
		"internal/app/store_test.go":        true,
	} {
		if allowSQL(name) != want {
			t.Errorf("%s: expected allowed=%t", name, want)
		}
	}
}
