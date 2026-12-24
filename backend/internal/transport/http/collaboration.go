package http

import (
	"crypto/rand"
	"encoding/json"
	"net/http"
	"strings"
	"sync"
	"time"

	"golang.org/x/time/rate"

	"github.com/s4na/kifu/internal/app"
)

//declscope:shared // Signaling handlers and protocol tests share the request shape.
type signalRequest struct {
	Issue         int64  `json:"issue"`
	Version       int64  `json:"version"`
	Session       string `json:"session"`
	Action        string `json:"action"`
	To            string `json:"to"`
	SocketCapable bool   `json:"socketCapable"`
	RelayCapable  bool   `json:"relayCapable"`
	SDP           string `json:"sdp"`
}
type description struct {
	From string `json:"from"`
	Type string `json:"type"`
	SDP  string `json:"sdp"`
}

//declscope:shared // Socket delivery and signaling track the same participant.
type participant struct {
	id, member, handle string
	issue, version     int64
	expires            time.Time
	inbox              []description
	nextTURN           time.Time
	socket             *socketClient
}

//declscope:shared // Collaboration handlers use a common participant snapshot.
type roster struct {
	Session   string            `json:"session"`
	ID        string            `json:"id"`
	Peers     map[string]string `json:"peers"`
	Messages  []description     `json:"messages"`
	WebSocket bool              `json:"websocket"`
	Relay     bool              `json:"relay"`
	STUN      string            `json:"stun,omitempty"`
}

//declscope:shared // Signaling and sockets coordinate through one broker.
type broker struct {
	mu       sync.Mutex
	sessions map[string]*participant
}

func (b *broker) remove(session string) {
	if p := b.sessions[session]; p.socket != nil {
		p.socket.cancel()
	}
	delete(b.sessions, session)
}

//declscope:shared // The router exposes the broker signaling endpoint.
func (b *broker) signal(s app.Services) http.HandlerFunc {
	sockets := s.Collaboration.Transport == "websocket"
	relay := s.Collaboration.TURN.Enabled
	turnLimit := rate.NewLimiter(1, 12)
	mu, sessions := &b.mu, b.sessions
	return func(w http.ResponseWriter, r *http.Request) {
		user, ok := currentUser(r)
		if !ok {
			http.Error(w, "Unauthorized", 401)
			return
		}
		member := user.ID
		var req signalRequest
		decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 32<<10))
		decoder.DisallowUnknownFields()
		if r.Header.Get("Content-Type") != "application/json" || decoder.Decode(&req) != nil || req.Issue <= 0 || req.Version <= 0 {
			http.Error(w, "Invalid request", 400)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		if req.Action == "join" {
			if (relay && !req.RelayCapable) || (sockets && !req.SocketCapable) {
				http.Error(w, "Reload client", 409)
				return
			}
			i, err := s.Items.Get("issue", req.Issue)
			if err != nil || i.Version != req.Version || i.Archived != "" {
				http.Error(w, "Reload issue", 409)
				return
			}
		}
		now := time.Now()
		out := roster{Peers: map[string]string{}, Relay: relay, WebSocket: sockets}
		if !relay && !sockets {
			out.STUN = s.Collaboration.STUN
		}
		mu.Lock()
		for key, p := range sessions {
			if !p.expires.After(now) {
				b.remove(key)
			}
		}
		session := req.Session
		same := func(p *participant) bool { return p != nil && p.issue == req.Issue && p.version == req.Version }
		if req.Action == "join" {
			count := 0
			for _, p := range sessions {
				if same(p) {
					if p.member == member {
						mu.Unlock()
						http.Error(w, "Already joined", 409)
						return
					}
					count++
				}
			}
			if count >= 6 || len(sessions) >= 256 {
				mu.Unlock()
				http.Error(w, "Full", 429)
				return
			}
			session = rand.Text()
			sessions[session] = &participant{id: rand.Text(), member: member, handle: user.Handle, issue: req.Issue, version: req.Version}
		}
		me := sessions[session]
		if !same(me) || me.member != member {
			mu.Unlock()
			http.Error(w, "Expired", 403)
			return
		}
		me.expires = now.Add(45 * time.Second)
		var target *participant
		for _, p := range sessions {
			if same(p) && p != me {
				out.Peers[p.id] = p.handle
				if p.id == req.To {
					target = p
				}
			}
		}
		switch req.Action {
		case "turn":
			if !relay || len(out.Peers) == 0 {
				mu.Unlock()
				http.Error(w, "Relay unavailable", 403)
				return
			}
			if now.Before(me.nextTURN) || !turnLimit.Allow() {
				mu.Unlock()
				http.Error(w, "Too many requests", 429)
				return
			}
			me.nextTURN = now.Add(time.Minute)
			mu.Unlock()
			serveTURN(w, r, s.Collaboration.TURN)
			return
		case "leave":
			b.remove(session)
		case "join", "poll":
			out.ID = me.id
			out.Session = session
			out.Messages = me.inbox
			me.inbox = nil
		case "offer", "answer":
			if sockets || target == nil || len(target.inbox) >= 12 || (req.Action == "offer") != (me.id < target.id) ||
				!strings.HasPrefix(req.SDP, "v=0\r\n") || strings.Count(req.SDP, "\nm=") != 1 ||
				!strings.Contains(req.SDP, "\nm=application ") || !strings.Contains(req.SDP, "a=fingerprint:sha-256 ") {
				mu.Unlock()
				http.Error(w, "Invalid signal", 400)
				return
			}
			target.inbox = append(target.inbox, description{me.id, req.Action, req.SDP})
		default:
			mu.Unlock()
			http.Error(w, "Invalid action", 400)
			return
		}
		mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(out)
	}
}
