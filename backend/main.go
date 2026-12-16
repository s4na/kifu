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
	"time"

	"github.com/modelcontextprotocol/go-sdk/mcp"
	"github.com/s4na/kifu/internal/app"
	"github.com/s4na/kifu/internal/backup"
	"github.com/s4na/kifu/internal/persistence/sqlite"
	"github.com/s4na/kifu/internal/transport/cli"
	web "github.com/s4na/kifu/internal/transport/http"
	mcpserver "github.com/s4na/kifu/internal/transport/mcp"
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
	store := backup.Store{Dir: filepath.Dir(path)}
	command := len(os.Args) > 2 && os.Args[1] == "cli" && os.Args[2] == "backup"
	lock, err := store.Lock(command && len(os.Args) > 3 && os.Args[3] == "restore")
	if err != nil {
		log.Fatal(err)
	}
	defer lock.Close()
	if command {
		out, err := store.Run(os.Args[3:])
		if err != nil {
			log.Fatal(err)
		}
		if err := json.NewEncoder(os.Stdout).Encode(out); err != nil {
			log.Fatal(err)
		}
		return
	}
	if mode != "demo" {
		daily := func() {
			if err := store.Daily(); err != nil {
				log.Printf("自動バックアップ失敗: %v", err)
			}
		}
		daily()
		go func() {
			for range time.Tick(time.Hour) {
				daily()
			}
		}()
	}
	data, err := os.ReadFile("/kifu.yaml")
	if err != nil && !os.IsNotExist(err) {
		log.Fatal(err)
	}
	db, err := sqlite.Open(path)
	if err != nil {
		log.Fatal(err)
	}
	defer db.Close()
	source := "web"
	if len(os.Args) > 1 && (os.Args[1] == "cli" || os.Args[1] == "mcp") {
		source = os.Args[1]
	}
	s := app.New(db.WithSource(source))
	if err := s.Configure(mode, data); err != nil {
		log.Fatal(err)
	}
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
	if err := web.Run(s, files, mode, port, filepath.Dir(path)); err != nil {
		log.Fatal(err)
	}
}
