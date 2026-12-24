package store

import (
	"github.com/s4na/kifu/internal/directory"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

type Repository struct {
	DB        sqlite.DB
	Directory directory.Directory
	Members   map[string][]string
}
