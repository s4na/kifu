package http

import (
	"context"
	"encoding/json"
	"net/http"
	"regexp"
	"time"

	"github.com/coder/websocket"
)

type socketFrame struct {
	kind websocket.MessageType
	data []byte
}

//declscope:shared // Signaling must track the active socket for each participant.
type socketClient struct {
	out    chan socketFrame
	cancel context.CancelFunc
}

//declscope:shared // Connection setup and socket checks must agree on the scheme.
func socketScheme(r *http.Request) string {
	if r.TLS != nil || r.Header.Get("X-Forwarded-Proto") == "https" {
		return "wss"
	}
	return "ws"
}

// Called with the broker locked. Disconnect a slow reader instead of
// silently dropping a document update or blocking other rooms.
func (c *socketClient) enqueue(f socketFrame) {
	select {
	case c.out <- f:
	default:
		c.cancel()
	}
}

func (b *broker) room(me *participant) []*participant {
	var peers []*participant
	now := time.Now()
	for _, p := range b.sessions {
		if p != me && p.socket != nil && p.issue == me.issue && p.version == me.version && p.expires.After(now) {
			peers = append(peers, p)
		}
	}
	return peers
}

func control(v any) socketFrame {
	data, _ := json.Marshal(v)
	return socketFrame{websocket.MessageText, data}
}

// Only send a fresh roster when a connection changes. Browsers supply
// the missing Yjs state, including after a proxy timeout.
func (b *broker) announce(me *participant) {
	for _, p := range append(b.room(me), me) {
		if p.socket == nil {
			continue
		}
		peers := map[string]string{}
		for _, other := range b.room(p) {
			peers[other.id] = other.handle
		}
		p.socket.enqueue(control(map[string]any{"peers": peers, "sync": me.socket != nil}))
	}
}

var cursorPosition = regexp.MustCompile(`^[0-9]{1,6}$`)

//declscope:shared // The router exposes the live collaboration socket.
func (b *broker) socket(w http.ResponseWriter, r *http.Request) {
	user, ok := currentUser(r)
	scheme := "http"
	if socketScheme(r) == "wss" {
		scheme = "https"
	}
	if !ok || r.Header.Get("Origin") != scheme+"://"+r.Host {
		http.Error(w, "Forbidden", 403)
		return
	}
	conn, err := websocket.Accept(w, r, nil)
	if err != nil {
		return
	}
	defer conn.CloseNow()
	// Do not expose the private session in request URLs or access logs.
	conn.SetReadLimit(128)
	handshake, done := context.WithTimeout(r.Context(), 5*time.Second)
	kind, data, err := conn.Read(handshake)
	done()
	if err != nil || kind != websocket.MessageText {
		return
	}
	session := string(data)
	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()
	client := &socketClient{out: make(chan socketFrame, 32), cancel: cancel}
	b.mu.Lock()
	me := b.sessions[session]
	if me == nil || me.member != user.ID || !me.expires.After(time.Now()) {
		b.mu.Unlock()
		return
	}
	if me.socket != nil {
		me.socket.cancel()
	}
	me.socket = client
	b.announce(me)
	b.mu.Unlock()
	defer func() {
		b.mu.Lock()
		defer b.mu.Unlock()
		if me.socket == client {
			me.socket = nil
			b.announce(me)
		}
	}()
	conn.SetReadLimit(48 << 10)
	go func() {
		defer cancel()
		tick := time.NewTicker(5 * time.Second)
		defer tick.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-tick.C:
				b.mu.Lock()
				expired := !me.expires.After(time.Now())
				b.mu.Unlock()
				if expired {
					return
				}
			case frame := <-client.out:
				write, finish := context.WithTimeout(ctx, 5*time.Second)
				err := conn.Write(write, frame.kind, frame.data)
				finish()
				if err != nil {
					return
				}
			}
		}
	}()
	since := time.Now()
	count, total := 0, 0
	for {
		kind, data, err := conn.Read(ctx)
		if err != nil || len(data) == 0 {
			return
		}
		if time.Since(since) >= time.Second {
			since = time.Now()
			count = 0
		}
		count++
		if count > 100 {
			return
		}
		frame := socketFrame{kind, data}
		if kind == websocket.MessageText {
			if !cursorPosition.Match(data) {
				return
			}
			frame = control(map[string]string{"from": me.id, "cursor": string(data)})
		} else {
			total += len(data)
			if total > 4<<20 {
				return
			}
		}
		b.mu.Lock()
		if b.sessions[session] != me || me.socket != client || !me.expires.After(time.Now()) {
			b.mu.Unlock()
			return
		}
		for _, p := range b.room(me) {
			p.socket.enqueue(frame)
		}
		b.mu.Unlock()
	}
}
