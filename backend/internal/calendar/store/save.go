package store

import (
	"encoding/json"
	"errors"

	"github.com/s4na/kifu/internal/persistence/sqlite"
	"github.com/s4na/kifu/internal/recurrence"
)

func (s Repository) SaveCalendar(c recurrence.Calendar) (recurrence.Calendar, error) {
	data, err := json.Marshal(c)
	if err != nil {
		return c, err
	}
	err = s.DB.Write(func(tx sqlite.Tx) error {
		var used bool
		if err := tx.QueryRow("SELECT EXISTS(SELECT 1 FROM calendars WHERE name=? AND id<>?)", c.Name, c.ID).Scan(&used); err != nil {
			return err
		}
		if used {
			return errors.New("同じ名前のカレンダーがあります")
		}
		if c.ID == 0 {
			return tx.QueryRow("INSERT INTO calendars(name,settings) VALUES(?,?) RETURNING id,version", c.Name, string(data)).Scan(&c.ID, &c.Version)
		}
		return sqlite.UpdateError(tx.QueryRow("UPDATE calendars SET name=?,settings=?,version=version+1 WHERE id=? AND version=? RETURNING version", c.Name, string(data), c.ID, c.Version).Scan(&c.Version))
	})
	return c, err
}
