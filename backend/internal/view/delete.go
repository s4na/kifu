package view

import "errors"

func (s ScopedService) DeleteScopedView(v ScopedVersion) (ScopedVersion, error) {
	if v.ID <= 0 || v.Version <= 0 {
		return ScopedVersion{}, errors.New("ビューの ID と版番号を確認してください")
	}
	return v, s.store.Remove(v)
}
