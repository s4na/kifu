// Command archlint defines the architecture rules specific to this module.
package main

import (
	"fmt"
	"log"
	"os"
	"strings"

	"github.com/s4na/kifu/internal/archlint"
)

//declscope:shared // The package policy and its tests use this SQL placement rule.
func allowSQL(name string) bool {
	if strings.HasSuffix(name, "_test.go") || strings.HasPrefix(name, "internal/persistence/sqlite/") {
		return true
	}
	parts := strings.Split(name, "/")
	return len(parts) >= 4 && parts[0] == "internal" && parts[2] == "store"
}

func main() {
	log.SetFlags(0)
	config, err := os.ReadFile(".golangci.yml")
	if err != nil {
		log.Fatal(err)
	}
	generated, err := configure(string(config))
	if err != nil {
		log.Fatal(err)
	}
	if len(os.Args) == 2 && os.Args[1] == "-generate" {
		if err := os.WriteFile(".golangci.yml", []byte(generated), 0644); err != nil {
			log.Fatal(err)
		}
		return
	}
	if generated != string(config) {
		log.Fatal("run go generate ./cmd/archlint to refresh depguard")
	}
	findings, err := policy().Check(os.DirFS("."))
	if err != nil {
		log.Fatal(err)
	}
	for _, f := range findings {
		fmt.Fprintln(os.Stderr, f)
	}
	if len(findings) > 0 {
		os.Exit(1)
	}
	module := policy().Module
	internal := module + "/internal/"
	cases := []archlint.ImportCase{
		{File: "internal/issue/network.go", Import: "net", Denied: true},
		{File: "internal/issue/exec.go", Import: "os/exec", Denied: true},
		{File: "internal/issue/logger.go", Import: "log/slog", Denied: true},
		{File: "internal/issue/clock.go", Import: "time", Expression: "time.Now()", Denied: true},
		{File: "internal/item/domain/random.go", Import: "math/rand", Expression: "rand.Int()", Denied: true},
		{File: "internal/comment/clock.go", Import: "time", Expression: "time.Now()", Denied: true},
		{File: "internal/persistence/sqlite/inverse.go", Import: internal + "item", Denied: true},
		{File: "internal/persistence/sqlite/conflict.go", Import: internal + "concurrency"},
		{File: "internal/notification/other.go", Import: internal + "view", Denied: true},
		{File: "internal/demo/store/demo.go", Import: internal + "item/store"},
		{File: "internal/demo/store/other.go", Import: internal + "notification/store", Denied: true},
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
