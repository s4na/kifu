package main

import (
	"context"
	"embed"
	"encoding/json"
	"errors"
	"flag"
	"io/fs"
	"log"
	"os"
	"path/filepath"

	"github.com/modelcontextprotocol/go-sdk/mcp"
	"github.com/s4na/kifu/internal/app"
	"github.com/s4na/kifu/internal/persistence/sqlite"
	"github.com/s4na/kifu/internal/transport/cli"
	web "github.com/s4na/kifu/internal/transport/http"
	mcpserver "github.com/s4na/kifu/internal/transport/mcp"
	"go.yaml.in/yaml/v3"
)

var version = "dev"

//go:embed dist
var assets embed.FS

func main() {
	mode, port := os.Getenv("KIFU_ENV"), os.Getenv("PORT")
	path := "/data/kifu.sqlite3"
	switch mode {
	case "production", "development", "test":
	case "demo":
		path = "/demo/kifu.sqlite3"
	default:
		log.Fatal("Use bin/kifu")
	}
	cfg := map[string]struct {
		Query string `yaml:"default_query"`
	}{}
	if b, err := os.ReadFile("/kifu.yaml"); err == nil {
		if err := yaml.Unmarshal(b, &cfg); err != nil {
			log.Fatal(err)
		}
	} else if !os.IsNotExist(err) {
		log.Fatal(err)
	}
	db, err := sqlite.Open(path)
	if err != nil {
		log.Fatal(err)
	}
	defer db.Close()
	s := app.New(db)
	s.Config = app.Config{Mode: mode, Query: cfg[mode].Query}
	if len(os.Args) > 1 && os.Args[1] == "cli" {
		log.SetFlags(0)
		if mode == "demo" {
			if err := db.SeedDemoIfEmpty(); err != nil {
				log.Fatal(err)
			}
		}
		out, err := cli.Run(s, os.Args[2:])
		if errors.Is(err, flag.ErrHelp) {
			return
		}
		if err != nil {
			log.Fatal(err)
		}
		enc := json.NewEncoder(os.Stdout)
		enc.SetIndent("", "  ")
		if err := enc.Encode(out); err != nil {
			log.Fatal(err)
		}
		return
	}
	if mode == "demo" {
		if err := s.ResetDemo(); err != nil {
			log.Fatal(err)
		}
	}
	if len(os.Args) > 1 && os.Args[1] == "mcp" {
		server, err := mcpserver.New(s, version)
		if err != nil {
			log.Fatal(err)
		}
		if err := server.Run(context.Background(), &mcp.StdioTransport{}); err != nil {
			log.Fatal(err)
		}
		return
	}
	files, err := fs.Sub(assets, "dist")
	if err != nil {
		log.Fatal(err)
	}
	if err := web.Run(s, files, mode, port, cfg[mode].Query, filepath.Dir(path)); err != nil {
		log.Fatal(err)
	}
}
