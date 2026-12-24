package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"

	"github.com/s4na/kifu/internal/persistence/sqlite"
	"github.com/s4na/kifu/internal/review"
)

func receive(ctx context.Context, tx sqlite.Tx, keys []string) (review.Delivery, error) {
	var ready []review.Message
	var explain review.Message
	var explainKey string
	for _, key := range keys {
		var raw []byte
		var count int
		err := tx.QueryRowContext(ctx, `SELECT messages,received FROM reviews WHERE wait_key=? AND NOT EXISTS(SELECT 1 FROM reviews newer WHERE newer.previous_id=reviews.id)`, key).Scan(&raw, &count)
		if errors.Is(err, sql.ErrNoRows) {
			return review.Delivery{}, errors.New("待機キーが無効か、再確認が依頼されています")
		}
		if err != nil {
			return review.Delivery{}, err
		}
		var messages []review.Message
		if err = json.Unmarshal(raw, &messages); err != nil {
			return review.Delivery{}, err
		}
		if count == len(messages) {
			if count > 0 && messages[count-1].Intent == "execute" {
				return review.Delivery{}, errors.New("実行依頼は受け取り済みです")
			}
			continue
		}
		if messages[count].Intent == "explain" {
			if explainKey == "" {
				explainKey = key
				explain = messages[count]
			}
		} else {
			ready = append(ready, messages[count])
		}
	}
	result := review.Delivery{Intent: "execute", Messages: ready}
	if explainKey != "" {
		keys = []string{explainKey}
		result = review.Delivery{Intent: "explain", Messages: []review.Message{explain}}
	} else if len(ready) != len(keys) {
		return review.Delivery{}, review.ErrPending
	}
	for _, key := range keys {
		if _, err := tx.ExecContext(ctx, "UPDATE reviews SET received=received+1 WHERE wait_key=?", key); err != nil {
			return review.Delivery{}, err
		}
	}
	return result, nil
}

func (s Repository) Receive(ctx context.Context, keys []string) (review.Delivery, error) {
	var result review.Delivery
	err := s.DB.Write(func(tx sqlite.Tx) error {
		var err error
		result, err = receive(ctx, tx, keys)
		return err
	})
	return result, err
}
