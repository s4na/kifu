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
	if s.Actor == "" || (in.Nickname != "" && !validLabel(in.Nickname, 100)) {
		return Nickname{}, errors.New("ログインしてニックネームを100文字以内で入力してください")
	}
	return in, s.store.SetNickname(s.Actor, in.Nickname)
}
