package sqlite

import (
	"database/sql"
	"errors"

	"github.com/s4na/kifu/internal/concurrency"
)

var ErrConflict = concurrency.ErrConflict

func UpdateError(err error) error {
	if errors.Is(err, sql.ErrNoRows) {
		return ErrConflict
	}
	return err
}
