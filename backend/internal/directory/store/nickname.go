package store

func (s Repository) SetNickname(actor, name string) error {
	if name == "" {
		_, err := s.DB.Exec("DELETE FROM nicknames WHERE user_id=?", actor)
		return err
	}
	_, err := s.DB.Exec("INSERT INTO nicknames(user_id,nickname) VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET nickname=excluded.nickname", actor, name)
	return err
}
