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
	result, claim, err := review.SelectDelivery(keys, func(key string) ([]review.Message, int, error) {
		var raw []byte
		var count int
		err := tx.QueryRowContext(ctx, `SELECT messages,received FROM reviews WHERE wait_key=? AND NOT EXISTS(SELECT 1 FROM reviews newer WHERE newer.previous_id=reviews.id)`, key).Scan(&raw, &count)
		if errors.Is(err, sql.ErrNoRows) {
			return nil, 0, errors.New("待機キーが無効か、再確認が依頼されています")
		}
		if err != nil {
			return nil, 0, err
		}
		var messages []review.Message
		if err = json.Unmarshal(raw, &messages); err != nil {
			return nil, 0, err
		}
		return messages, count, nil
	})
	if err != nil {
		return review.Delivery{}, err
	}
	for _, key := range claim {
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
