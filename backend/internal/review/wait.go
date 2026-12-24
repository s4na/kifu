package review

import (
	"context"
	"errors"
	"time"
)

type WaitRequest struct {
	Keys []string `json:"keys" jsonschema:"wait_key values from this thread's create_review calls, in display order."`
}

type Delivery struct {
	Intent   string    `json:"intent"`
	Messages []Message `json:"messages,omitempty"`
}

var ErrPending = errors.New("回答待ち")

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
		result, err := s.store.Receive(ctx, req.Keys)
		if !errors.Is(err, ErrPending) {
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
