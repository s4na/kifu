package cli

import (
	"errors"
	"io"
	"os"
	"path/filepath"
	"syscall"

	"github.com/s4na/kifu/internal/domain/directory"
)

// DirectoryCommand is available only to the local operator of a JSON workspace.
func DirectoryCommand(path string, args []string, input io.Reader) (any, error) {
	// Serialize concurrent administrator updates across CLI containers while
	// leaving readers on the previous complete file until the rename.
	if len(args) == 2 && (args[1] == "save" || args[1] == "import") {
		lock, err := os.OpenFile(filepath.Join(filepath.Dir(path), ".directory.lock"), os.O_CREATE|os.O_RDWR, 0600)
		if err != nil {
			return nil, err
		}
		defer lock.Close()
		if err := syscall.Flock(int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
			return nil, errors.New("別の名簿の更新が終わってから再実行してください")
		}
	}
	var count int
	var err error
	switch {
	case len(args) == 2 && args[0] == "directory" && args[1] == "export":
		return directory.ReadJSON(path)
	case len(args) == 3 && args[0] == "user" && args[1] == "show":
		d, err := directory.ReadJSON(path)
		if err != nil {
			return nil, err
		}
		for _, u := range d.Users {
			if u.ID == args[2] {
				return u, nil
			}
		}
		return nil, errors.New("指定された ID のユーザーが見つかりません")
	case len(args) == 2 && args[0] == "directory" && args[1] == "import":
		count, err = directory.ImportJSON(path, input)
	case len(args) == 2 && args[0] == "user" && args[1] == "save":
		count, err = directory.SaveJSONUser(path, input)
	default:
		return nil, errUsage
	}
	if err != nil {
		return nil, err
	}
	return map[string]any{"users": count, "message": "名簿を保存しました。起動中の Web と MCP を再起動すると変更が反映されます。"}, nil
}
