package store

import "github.com/s4na/kifu/internal/persistence/sqlite"

type Repository struct{ DB sqlite.DB }

func (s Repository) Actor() string { return s.DB.Actor }
