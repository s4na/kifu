// Command archlint defines the architecture rules specific to this module.
package main

import (
	"fmt"
	"log"
	"os"
	"strings"

	"github.com/s4na/kifu/internal/archlint"
)

func allowSQL(name string) bool {
	if strings.HasSuffix(name, "_test.go") || strings.HasPrefix(name, "internal/persistence/sqlite/") {
		return true
	}
	switch name {
	case "internal/app/demo.go", "internal/app/demo_dates.go", "internal/app/services.go", "internal/backup/backup.go":
		return true
	}
	parts := strings.Split(name, "/")
	return len(parts) >= 4 && parts[0] == "internal" && parts[2] == "store"
}

func main() {
	log.SetFlags(0)
	findings, err := archlint.CheckSource(os.DirFS("."), allowSQL)
	if err != nil {
		log.Fatal(err)
	}
	for _, f := range findings {
		fmt.Fprintln(os.Stderr, f)
	}
	if len(findings) > 0 {
		os.Exit(1)
	}
	config, err := os.ReadFile(".golangci.yml")
	if err != nil {
		log.Fatal(err)
	}
	const module = "github.com/s4na/kifu"
	const internal = module + "/internal/"
	cases := []archlint.ImportCase{
		{File: "internal/archlint/app.go", Import: internal + "issue", Denied: true},
		{File: "internal/item/cross.go", Import: internal + "review/store", Denied: true},
		{File: "internal/item/sub/deep/sql.go", Import: "database/sql", Denied: true},
		{File: "internal/item/web.go", Import: "net/http", Denied: true},
		{File: "internal/item/env.go", Import: "os", Denied: true},
		{File: "internal/issue/service.go", Import: internal + "directory", Denied: true},
		{File: "internal/item/domain/nested.go", Import: internal + "directory", Denied: true},
		{File: "internal/item/store/cross.go", Import: internal + "review/store", Denied: true},
		{File: "internal/search/store/cross.go", Import: internal + "calendar/store", Denied: true},
		{File: "internal/comment/store/cross.go", Import: internal + "calendar/store", Denied: true},
		{File: "internal/sprint/store/cross.go", Import: internal + "notification/store", Denied: true},
		{File: "internal/transport/http/direct.go", Import: internal + "item/store", Denied: true},
		{File: "internal/transport/cli/direct.go", Import: "database/sql", Denied: true},
		{File: "internal/transport/mcp/direct.go", Import: internal + "persistence/sqlite", Denied: true},
		{File: "internal/item/model.go", Import: internal + "issue"},
		{File: "internal/item/store/calendar.go", Import: internal + "calendar/store"},
		{File: "internal/comment/store/notify.go", Import: internal + "notification/store"},
		{File: "internal/sprint/store/activity.go", Import: internal + "activity/store"},
		{File: "internal/transport/http/service.go", Import: internal + "item"},
	}
	if err := archlint.CheckImports(os.Args[1:], module, config, cases); err != nil {
		log.Fatal(err)
	}
}
