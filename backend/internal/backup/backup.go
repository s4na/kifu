// Package backup creates per-mode snapshots with a consistent SQLite database and local images.
package backup

import (
	"archive/zip"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"syscall"
	"time"

	_ "github.com/mattn/go-sqlite3"
)

//declscope:shared // Backup and restore must agree on the database entry name.
const filename = "kifu.sqlite3"

//declscope:shared // Backup and restore accept the same image paths.
var image = regexp.MustCompile(`^images/issues/[0-9a-f-]{36}\.(jpg|png|webp|gif)$`)

//declscope:shared // Backup and restore validate the same archive naming scheme.
var archive = regexp.MustCompile(`^(auto-[0-9]{8}|(manual|before-restore)-[0-9]{8}T[0-9]{6}\.[0-9]{9})\.zip$`)

type Store struct{ Dir string }

func (s Store) Lock(exclusive bool) (*os.File, error) {
	f, err := os.OpenFile(filepath.Join(s.Dir, ".kifu.lock"), os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return nil, err
	}
	how := syscall.LOCK_SH
	if exclusive {
		how = syscall.LOCK_EX
	}
	if err := syscall.Flock(int(f.Fd()), how|syscall.LOCK_NB); err != nil {
		_ = f.Close()
		return nil, fmt.Errorf("復元時は同じモードの Web・MCP・CLI を停止してください: %w", err)
	}
	return f, nil
}

//declscope:shared // Backup and restore resolve archives under the same directory.
func (s Store) path(name string) string { return filepath.Join(s.Dir, "backups", name) }

//declscope:shared // Archive management and restore share snapshot discovery.
func (s Store) list() ([]string, error) {
	names := []string{}
	entries, err := os.ReadDir(s.path(""))
	if err != nil && !os.IsNotExist(err) {
		return nil, err
	}
	for _, e := range entries {
		if e.Type().IsRegular() && archive.MatchString(e.Name()) {
			names = append(names, e.Name())
		}
	}
	slices.Reverse(names)
	return names, nil
}

func (s Store) Daily() error {
	name := "auto-" + time.Now().UTC().Format("20060102") + ".zip"
	if _, err := os.Stat(s.path(name)); err == nil {
		return nil
	}
	if _, err := os.Stat(filepath.Join(s.Dir, filename)); os.IsNotExist(err) {
		return nil
	}
	if err := s.save(name); err != nil {
		return err
	}
	names, err := s.list()
	if err != nil {
		return err
	}
	count := 0
	for _, entry := range names {
		if strings.HasPrefix(entry, "auto-") {
			count++
			if count > 7 {
				if err := os.Remove(s.path(entry)); err != nil && !os.IsNotExist(err) {
					return err
				}
			}
		}
	}
	return nil
}

//declscope:shared // Restore saves a safety snapshot using the standard backup flow.
func (s Store) create(prefix string) (string, error) {
	name := prefix + "-" + time.Now().UTC().Format("20060102T150405.000000000") + ".zip"
	return name, s.save(name)
}

func (s Store) save(name string) error {
	if err := os.MkdirAll(s.path(""), 0700); err != nil {
		return err
	}
	stage, err := os.MkdirTemp(s.path(""), ".creating-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(stage)
	db, err := sql.Open("sqlite3", filepath.Join(s.Dir, filename)+"?mode=ro&_busy_timeout=5000")
	if err != nil {
		return err
	}
	defer db.Close()
	snapshot := filepath.Join(stage, filename)
	if _, err = db.Exec("VACUUM INTO ?", snapshot); err != nil {
		return err
	}
	tmp := filepath.Join(stage, "snapshot.zip")
	f, err := os.OpenFile(tmp, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if err != nil {
		return err
	}
	defer f.Close()
	z := zip.NewWriter(f)
	if err := add(z, snapshot, filename); err != nil {
		return err
	}
	files, err := os.ReadDir(filepath.Join(s.Dir, "images/issues"))
	if err != nil && !os.IsNotExist(err) {
		return err
	}
	for _, entry := range files {
		path := "images/issues/" + entry.Name()
		if entry.Type().IsRegular() && image.MatchString(path) {
			if err := add(z, filepath.Join(s.Dir, path), path); err != nil {
				return err
			}
		}
	}
	if err := errors.Join(z.Close(), f.Sync(), f.Close()); err != nil {
		return err
	}
	return os.Rename(tmp, s.path(name))
}
func add(z *zip.Writer, path, name string) error {
	f, err := os.Open(path)
	if err != nil {
		return err
	}
	defer f.Close()
	w, err := z.Create(name)
	if err != nil {
		return err
	}
	_, err = io.Copy(w, f)
	return err
}
