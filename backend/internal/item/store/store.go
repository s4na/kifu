package store

import (
	"github.com/s4na/kifu/internal/directory"
	"github.com/s4na/kifu/internal/item"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

type Repository struct {
	DB        sqlite.DB
	Directory directory.Directory
	Members   map[string][]string
}

// Ports binds each item operation to the same connection and member context.
func (s *Repository) Ports() item.Stores {
	return item.Stores{Read: s, Navigation: s, Edit: s, Board: s, Order: s, Work: s}
}
