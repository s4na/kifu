package calendar

import (
	"encoding/json"
	"errors"
	"strings"

	"github.com/s4na/kifu/internal/persistence/sqlite"
	"github.com/s4na/kifu/internal/recurrence"
)

func (s Service) SaveCalendar(c recurrence.Calendar) (recurrence.Calendar, error) {
	c.Name = strings.TrimSpace(c.Name)
	if err := c.Validate(); err != nil {
		return c, err
	}
	if c.Name == recurrence.StandardCalendar().Name || (c.ID == 0) != (c.Version == 0) {
		return c, errors.New("標準は変更できません。別の名前で追加してください")
	}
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
