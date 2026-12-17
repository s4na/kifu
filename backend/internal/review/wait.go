package review

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"time"

	"github.com/s4na/kifu/internal/persistence/sqlite"
)

type WaitRequest struct {
	Keys []string `json:"keys" jsonschema:"wait_key values from this thread's create_review calls, in display order."`
}

type Delivery struct {
	Intent   string    `json:"intent"`
	Messages []Message `json:"messages,omitempty"`
}

var errPending = errors.New("回答待ち")

// Wait returns explanations immediately, but releases execution requests only
// when the whole group has been answered. One receiver claims each message.
func (s Service) Wait(ctx context.Context, req WaitRequest, timeout time.Duration) (Delivery, error) {
	if len(req.Keys) == 0 || len(req.Keys) > 50 {
		return Delivery{}, errors.New("同じ作業の待機キーを1〜50件指定してください")
	}
	seen := map[string]bool{}
	for _, key := range req.Keys {
		if key == "" || seen[key] {
			return Delivery{}, errors.New("待機キーが空か重複しています")
		}
		seen[key] = true
	}
	timer := time.NewTimer(timeout)
	defer timer.Stop()
	for {
		if err := ctx.Err(); err != nil {
			return Delivery{}, err
		}
		var result Delivery
		err := s.DB.Write(func(tx sqlite.Tx) error {
			var err error
			result, err = receive(ctx, tx, req.Keys)
			return err
		})
		if !errors.Is(err, errPending) {
			return result, err
		}
		select {
		case <-ctx.Done():
			return Delivery{}, ctx.Err()
		case <-timer.C:
			return Delivery{Intent: "pending"}, nil
		case <-time.After(2 * time.Second):
		}
	}
}

func receive(ctx context.Context, tx sqlite.Tx, keys []string) (Delivery, error) {
	var ready []Message
	var explain Message
	var explainKey string
	for _, key := range keys {
		var raw []byte
		var count int
		err := tx.QueryRowContext(ctx, `SELECT messages,received FROM reviews WHERE wait_key=? AND NOT EXISTS(SELECT 1 FROM reviews newer WHERE newer.previous_id=reviews.id)`, key).Scan(&raw, &count)
		if errors.Is(err, sql.ErrNoRows) {
			return Delivery{}, errors.New("待機キーが無効か、再確認が依頼されています")
		}
		if err != nil {
			return Delivery{}, err
		}
		var messages []Message
		if err = json.Unmarshal(raw, &messages); err != nil {
			return Delivery{}, err
		}
		if count == len(messages) {
			if count > 0 && messages[count-1].Intent == "execute" {
				return Delivery{}, errors.New("実行依頼は受け取り済みです")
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
	result := Delivery{Intent: "execute", Messages: ready}
	if explainKey != "" {
		keys = []string{explainKey}
		result = Delivery{Intent: "explain", Messages: []Message{explain}}
	} else if len(ready) != len(keys) {
		return Delivery{}, errPending
	}
	for _, key := range keys {
		if _, err := tx.ExecContext(ctx, "UPDATE reviews SET received=received+1 WHERE wait_key=?", key); err != nil {
			return Delivery{}, err
		}
	}
	return result, nil
}
