package backup

import (
	"archive/zip"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"

	"github.com/s4na/kifu/internal/persistence/sqlite"
)

func unpack(path, stage string) error {
	z, err := zip.OpenReader(path)
	if err != nil {
		return err
	}
	defer z.Close()
	found := false
	for _, entry := range z.File {
		if entry.Name == filename {
			found = true
		} else if !image.MatchString(entry.Name) {
			return errors.New("バックアップ内のファイル名が不正です")
		}
		if err := extract(entry, filepath.Join(stage, entry.Name)); err != nil {
			return err
		}
	}
	if !found {
		return errors.New("バックアップにデータベースがありません")
	}
	return nil
}
func extract(entry *zip.File, path string) error {
	src, err := entry.Open()
	if err != nil {
		return err
	}
	defer src.Close()
	if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
		return err
	}
	dst, err := os.OpenFile(path, os.O_CREATE|os.O_WRONLY|os.O_EXCL, 0600)
	if err != nil {
		return err
	}
	_, err = io.Copy(dst, src)
	return errors.Join(err, dst.Sync(), dst.Close())
}

// restore requires an exclusive mode lock. Validate and migrate a private copy first.
//
//declscope:shared // Restore tests exercise the archive replacement procedure.
func (s Store) restore(name string) (string, error) {
	if !archive.MatchString(name) {
		return "", errors.New("backup list のファイル名を指定してください")
	}
	stage, err := os.MkdirTemp(s.Dir, ".restore-")
	if err != nil {
		return "", err
	}
	defer os.RemoveAll(stage)
	if err := unpack(s.path(name), stage); err != nil {
		return "", err
	}
	restored := filepath.Join(stage, filename)
	if err := sqlite.CheckSnapshot(restored); err != nil {
		return "", err
	}
	current := filepath.Join(s.Dir, filename)
	recovery := ""
	if _, err := os.Stat(current); err == nil {
		if err := sqlite.Checkpoint(current); err != nil {
			return "", err
		}
		recovery, err = s.create("before-restore")
		if err != nil {
			return "", err
		}
	} else if !os.IsNotExist(err) {
		return "", err
	}
	for _, suffix := range []string{"-wal", "-journal", "-shm"} {
		if _, err := os.Stat(current + suffix); !os.IsNotExist(err) {
			return "", fmt.Errorf("復元できません。SQLite の %s が残っています", suffix)
		}
	}
	// Images are immutable. Keep later images alongside those referenced by the snapshot.
	images := filepath.Join(stage, "images/issues")
	entries, err := os.ReadDir(images)
	if err != nil && !os.IsNotExist(err) {
		return "", err
	}
	for _, e := range entries {
		dst := filepath.Join(s.Dir, "images/issues", e.Name())
		if err := os.MkdirAll(filepath.Dir(dst), 0700); err != nil {
			return "", err
		}
		if err := os.Rename(filepath.Join(images, e.Name()), dst); err != nil {
			return "", err
		}
	}
	return recovery, os.Rename(restored, current)
}
