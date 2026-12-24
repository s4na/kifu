package backup

import "errors"

func (s Store) Run(args []string) (any, error) {
	if len(args) == 1 && args[0] == "list" {
		return s.list()
	}
	if len(args) == 1 && args[0] == "create" {
		return s.create("manual")
	}
	if len(args) == 3 && args[0] == "restore" && args[2] == "--confirm" {
		previous, err := s.restore(args[1])
		return map[string]string{"restored": args[1], "previous": previous}, err
	}
	return nil, errors.New("kifu backup create | list | restore ファイル名 --confirm")
}
