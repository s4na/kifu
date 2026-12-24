package http

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/coder/websocket"
	"github.com/s4na/kifu/internal/app"
	"github.com/s4na/kifu/internal/item"
	"github.com/s4na/kifu/internal/persistence/sqlite"
)

func TestTransportConfig(t *testing.T) {
	for _, mode := range []string{"p2p", "websocket", "turn", "other"} {
		t.Run(mode, func(t *testing.T) {
			var s app.Services
			cfg := fmt.Sprintf("auth: {password: true}\ncollaboration: {enabled: true, transport: %s, cloudflare_turn: {key_id: example, api_token: example}}", mode)
			err := s.Configure("test", []byte(cfg))
			if (err != nil) != (mode == "other") || s.Collaboration.TURN.Enabled != (mode == "turn") {
				t.Fatalf("unexpected transport: %v", err)
			}
		})
	}
}

func TestSocketRelay(t *testing.T) {
	db, err := sqlite.Open(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	s := app.New(db)
	members := ""
	for _, name := range []string{"a", "b", "c"} {
		members += fmt.Sprintf("    %s: %x\n", name, sha256.Sum256([]byte(strings.Repeat(name, 40))))
	}
	if err := s.Configure("test", []byte("collaboration:\n  enabled: true\n  transport: websocket\n  members:\n"+members)); err != nil {
		t.Fatal(err)
	}
	issue := func() item.Item {
		i, err := s.Items.Save(item.Item{Kind: "issue", Title: "テスト"})
		if err != nil {
			t.Fatal(err)
		}
		return i
	}
	first, second := issue(), issue()
	srv := httptest.NewUnstartedServer(nil)
	srv.Config.Handler = routes(s, fstest.MapFS{}, "test", fmt.Sprint(srv.Listener.Addr().(*net.TCPAddr).Port), t.TempDir())
	srv.Start()
	defer srv.Close()
	ctx, cancel := context.WithTimeout(t.Context(), 8*time.Second)
	defer cancel()
	signal := func(user string, i item.Item, action, session string) roster {
		t.Helper()
		data, _ := json.Marshal(signalRequest{Issue: i.ID, Version: i.Version, Action: action, Session: session, SocketCapable: true})
		r, _ := http.NewRequestWithContext(ctx, "POST", srv.URL+"/api/collaboration", bytes.NewReader(data))
		r.SetBasicAuth(user, strings.Repeat(user, 40))
		r.Header.Set("Content-Type", "application/json")
		resp, err := http.DefaultClient.Do(r)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		var out roster
		if resp.StatusCode != 200 || json.NewDecoder(resp.Body).Decode(&out) != nil || !out.WebSocket || out.Relay {
			t.Fatalf("unexpected signal response %d", resp.StatusCode)
		}
		return out
	}
	a, b, c := signal("a", first, "join", ""), signal("b", first, "join", ""), signal("c", second, "join", "")
	dial := func(user, origin, session string) *websocket.Conn {
		t.Helper()
		r, _ := http.NewRequest("GET", srv.URL, nil)
		r.SetBasicAuth(user, strings.Repeat(user, 40))
		r.Header.Set("Origin", origin)
		conn, resp, err := websocket.Dial(ctx, srv.URL+"/api/collaboration/socket", &websocket.DialOptions{HTTPHeader: r.Header})
		if origin != srv.URL {
			if err == nil || resp == nil || resp.StatusCode != 403 {
				t.Fatal("cross-origin socket accepted")
			}
			return nil
		}
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _ = conn.CloseNow() })
		if err := conn.Write(ctx, websocket.MessageText, []byte(session)); err != nil {
			t.Fatal(err)
		}
		return conn
	}
	read := func(conn *websocket.Conn, kind websocket.MessageType) string {
		t.Helper()
		got, data, err := conn.Read(ctx)
		if err != nil || got != kind {
			t.Fatalf("read %v: %v", got, err)
		}
		return string(data)
	}
	dial("a", "https://example.org", a.Session)
	wrong := dial("b", srv.URL, a.Session)
	if _, _, err := wrong.Read(ctx); err == nil {
		t.Fatal("accepted another user's session")
	}
	ca := dial("a", srv.URL, a.Session)
	read(ca, websocket.MessageText)
	cc := dial("c", srv.URL, c.Session)
	read(cc, websocket.MessageText)
	cb := dial("b", srv.URL, b.Session)
	if !strings.Contains(read(ca, websocket.MessageText), b.ID) || !strings.Contains(read(cb, websocket.MessageText), a.ID) {
		t.Fatal("missing peers")
	}
	update := bytes.Repeat([]byte{1, 2, 3}, 1024)
	if err := ca.Write(ctx, websocket.MessageBinary, update); err != nil {
		t.Fatal(err)
	}
	if read(cb, websocket.MessageBinary) != string(update) {
		t.Fatal("changed payload")
	}
	if err := cb.Write(ctx, websocket.MessageText, []byte("42")); err != nil {
		t.Fatal(err)
	}
	cursor := read(ca, websocket.MessageText)
	if !strings.Contains(cursor, b.ID) || !strings.Contains(cursor, "42") {
		t.Fatal("wrong cursor")
	}
	_ = cb.CloseNow()
	read(ca, websocket.MessageText)
	cb = dial("b", srv.URL, b.Session)
	if !strings.Contains(read(ca, websocket.MessageText), `"sync":true`) {
		t.Fatal("missing resync")
	}
	read(cb, websocket.MessageText)
	signal("b", first, "leave", b.Session)
	if _, _, err := cb.Read(ctx); err == nil {
		t.Fatal("still connected after leave")
	}
	signal("c", second, "leave", c.Session)
	if _, _, err := cc.Read(ctx); err == nil {
		t.Fatal("cross-room message")
	}
	signal("a", first, "leave", a.Session)
}
