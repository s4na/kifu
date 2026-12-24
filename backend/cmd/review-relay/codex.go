package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"os"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
)

type client struct {
	//declscope:shared // Relay requests and shutdown use the same connection.
	conn *websocket.Conn
	cwd  os.FileInfo
	id   int
}

//declscope:shared // Relay startup needs the Codex handshake.
func connect(ctx context.Context, socket string) (*client, error) {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	transport := &http.Transport{DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
		return (&net.Dialer{}).DialContext(ctx, "unix", socket)
	}}
	conn, _, err := websocket.Dial(ctx, "ws://localhost/", &websocket.DialOptions{HTTPClient: &http.Client{Transport: transport}})
	if err != nil {
		return nil, err
	}
	conn.SetReadLimit(8 << 20)
	c := &client{conn: conn}
	err = c.call(ctx, "initialize", map[string]any{"clientInfo": map[string]string{"name": "kifu_review_relay", "version": "0.1"}}, nil)
	if err == nil {
		err = wsjson.Write(ctx, conn, map[string]string{"method": "initialized"})
	}
	if err != nil {
		_ = conn.CloseNow()
		return nil, err
	}
	return c, nil
}

func (c *client) call(ctx context.Context, method string, params, result any) error {
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	c.id++
	if err := wsjson.Write(ctx, c.conn, map[string]any{"id": c.id, "method": method, "params": params}); err != nil {
		return err
	}
	for {
		var response struct {
			ID     json.RawMessage
			Result json.RawMessage
			Error  *struct{ Code int }
			Method string
		}
		if err := wsjson.Read(ctx, c.conn, &response); err != nil {
			return err
		}
		if response.Method != "" || string(response.ID) != fmt.Sprint(c.id) {
			continue
		}
		if response.Error != nil {
			return fmt.Errorf("%s: RPC error %d", method, response.Error.Code)
		}
		if result == nil {
			return nil
		}
		return json.Unmarshal(response.Result, result)
	}
}

type threadInfo struct {
	Thread struct {
		ID     string
		Cwd    string
		Status struct{ Type string }
	}
}

//declscope:shared // Relay scheduling depends on the Codex idle state.
func (c *client) idle(ctx context.Context, thread string) error {
	var info threadInfo
	if err := c.call(ctx, "thread/read", map[string]any{"threadId": thread, "includeTurns": false}, &info); err != nil {
		return err
	}
	if info.Thread.ID != thread || info.Thread.Status.Type != "idle" {
		return fmt.Errorf("対象スレッドが待機中ではありません (%s)", info.Thread.Status.Type)
	}
	dir, err := os.Stat(info.Thread.Cwd)
	if err != nil || !dir.IsDir() || (c.cwd != nil && !os.SameFile(c.cwd, dir)) {
		return errors.New("作業ディレクトリを確認できないか、待機中に変更されました")
	}
	c.cwd = dir
	return nil
}

//declscope:shared // Relay operations share the Codex wire format.
func (c *client) send(ctx context.Context, thread, text string) error {
	if err := c.idle(ctx, thread); err != nil {
		return err
	}
	var reply struct{ Turn struct{ ID string } }
	params := map[string]any{"threadId": thread, "input": []map[string]string{{"type": "text", "text": text}}}
	if err := c.call(ctx, "turn/start", params, &reply); err != nil {
		return fmt.Errorf("受理を確認できません。再送前にスレッドを確認してください: %w", err)
	}
	if reply.Turn.ID == "" {
		return errors.New("ターンIDがありません。再送前にスレッドを確認してください")
	}
	fmt.Println("turn/start accepted:", reply.Turn.ID)
	return nil
}
