package calendar

import (
	"errors"
	"strings"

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
	return s.store.SaveCalendar(c)
}
