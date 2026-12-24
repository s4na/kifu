package jsonfile

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"unicode/utf8"

	"github.com/s4na/kifu/internal/directory"
)

// MaxJSONSize applies to both incoming data and the resulting file.
const MaxJSONSize = 64 << 20

var errJSONSize = errors.New("名簿の JSON は保存時の整形後も 64 MiB 以内にしてください")

// Only fields owned by the administrator belong in a JSON roster. For instance,
// owner, version and unlinked are set by the application, never by an import.
// Reject duplicate keys before an ambiguous access or id can be saved.
func validRosterValue(dec *json.Decoder) bool {
	token, err := dec.Token()
	if err != nil || token == nil {
		return false
	}
	if token != json.Delim('{') && token != json.Delim('[') {
		return true
	}
	seen := map[string]bool{}
	for dec.More() {
		if token == json.Delim('{') {
			key, err := dec.Token()
			name, ok := key.(string)
			if err != nil || !ok || seen[name] {
				return false
			}
			switch name {
			case "access":
				// Only an omitted grant may inherit the previous user's access.
				access, err := dec.Token()
				if err != nil || (access != "read" && access != "write") {
					return false
				}
				seen[name] = true
				continue
			case "users", "teams", "groups", "id", "nickname", "email", "jobs", "name", "members":
				seen[name] = true
			default:
				return false
			}
		}
		if !validRosterValue(dec) {
			return false
		}
	}
	_, err = dec.Token()
	return err == nil
}

func decodeRoster(input io.Reader, dst any) error {
	data, err := io.ReadAll(io.LimitReader(input, MaxJSONSize+1))
	if err != nil {
		return err
	}
	if len(data) > MaxJSONSize {
		return errJSONSize
	}
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	if !utf8.Valid(data) || dec.Decode(dst) != nil || dec.Decode(new(any)) != io.EOF ||
		!validRosterValue(json.NewDecoder(bytes.NewReader(data))) {
		return errors.New("名簿の JSON 形式、項目名、重複を確認してください")
	}
	return nil
}

func validateJSON(d directory.Directory) (directory.Directory, error) {
	if len(d.Users) == 0 {
		return directory.Directory{}, errors.New("名簿には 1 人以上のユーザーを指定してください")
	}
	for i, u := range d.Users {
		if u.Access == "" {
			d.Users[i].Access = "read"
		}
	}
	if d.Teams == nil {
		d.Teams = []directory.Group{}
	}
	if d.Groups == nil {
		d.Groups = []directory.Group{}
	}
	return (directory.Settings{Directory: d}).Load(nil)
}

func ReadJSON(path string) (directory.Directory, error) {
	f, err := os.Open(path)
	if err != nil {
		return directory.Directory{}, err
	}
	defer f.Close()
	var d directory.Directory
	if err := decodeRoster(f, &d); err != nil {
		return directory.Directory{}, err
	}
	return validateJSON(d)
}

func ImportJSON(path string, input io.Reader) (int, error) {
	var d directory.Directory
	if err := decodeRoster(input, &d); err != nil {
		return 0, err
	}
	return writeJSON(path, d)
}

// SaveJSONUser replaces one profile by stable ID without touching memberships.
// Omitted access keeps the existing grant. New users default to read.
func SaveJSONUser(path string, input io.Reader) (int, error) {
	var user directory.User
	if err := decodeRoster(input, &user); err != nil {
		return 0, err
	}
	d, err := ReadJSON(path)
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return 0, err
	}
	i := slices.IndexFunc(d.Users, func(u directory.User) bool { return u.ID == user.ID })
	if i < 0 {
		d.Users = append(d.Users, user)
	} else {
		if user.Access == "" {
			user.Access = d.Users[i].Access
		}
		d.Users[i] = user
	}
	return writeJSON(path, d)
}

// The CLI holds the write lock for the entire read/modify/write operation.
func writeJSON(path string, d directory.Directory) (int, error) {
	d, err := validateJSON(d)
	if err != nil {
		return 0, err
	}
	if err := WriteFile(path, d); err != nil {
		return 0, err
	}
	return len(d.Users), nil
}

// WriteFile publishes a validated roster or its provider cache in a single rename.
func WriteFile(path string, v any) error {
	data, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return err
	}
	if len(data)+1 > MaxJSONSize {
		return errJSONSize
	}
	tmp, err := os.CreateTemp(filepath.Dir(path), ".directory-*")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	_, writeErr := tmp.Write(append(data, '\n'))
	if err := errors.Join(writeErr, tmp.Close()); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), path)
}
