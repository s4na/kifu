package directory

import (
	"errors"
	"strings"
)

type Nickname struct {
	Nickname string `json:"nickname"`
}

func (s Service) Rename(in Nickname) (Nickname, error) {
	in.Nickname = strings.TrimSpace(in.Nickname)
	if s.DB.Actor == "" || (in.Nickname != "" && !validLabel(in.Nickname, 100)) {
		return Nickname{}, errors.New("ログインしてニックネームを100文字以内で入力してください")
	}
	return in, s.setNickname(s.DB.Actor, in.Nickname)
}

func (s Service) setNickname(actor, name string) error {
	if name == "" {
		_, err := s.DB.Exec("DELETE FROM nicknames WHERE user_id=?", actor)
		return err
	}
	_, err := s.DB.Exec("INSERT INTO nicknames(user_id,nickname) VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET nickname=excluded.nickname", actor, name)
	return err
}
