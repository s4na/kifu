package concurrency

import "errors"

var ErrConflict = errors.New("他の操作で更新されたため、保存できませんでした。最新の内容と版番号を取得し、変更した箇所だけ反映し直してください。")
