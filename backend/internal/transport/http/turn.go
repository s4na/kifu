package http

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/s4na/kifu/internal/app"
)

type iceServer struct {
	URLs       []string `json:"urls"`
	Username   string   `json:"username"`
	Credential string   `json:"credential"`
}

//declscope:shared // The router includes the TURN credentials endpoint.
func serveTURN(w http.ResponseWriter, r *http.Request, cfg app.CloudflareTURN) {
	ctx, cancel := context.WithTimeout(r.Context(), 7*time.Second)
	defer cancel()
	servers := turnServers(ctx, cfg)
	if len(servers) == 0 {
		http.Error(w, "TURN unavailable", http.StatusBadGateway)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string][]iceServer{"iceServers": servers})
}

func turnServers(ctx context.Context, cfg app.CloudflareTURN) []iceServer {
	endpoint := "https://rtc.live.cloudflare.com/v1/turn/keys/" + cfg.KeyID + "/credentials/generate-ice-servers"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, strings.NewReader(`{"ttl":43200}`))
	if err != nil {
		return nil
	}
	req.Header.Set("Authorization", "Bearer "+cfg.APIToken)
	req.Header.Set("Content-Type", "application/json")
	client := http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	resp, err := client.Do(req)
	if err != nil {
		return nil
	}
	defer resp.Body.Close()
	var result struct {
		Servers []iceServer `json:"iceServers"`
	}
	if resp.StatusCode != http.StatusCreated && resp.StatusCode != http.StatusOK {
		return nil
	}
	if json.NewDecoder(io.LimitReader(resp.Body, 32<<10)).Decode(&result) != nil {
		return nil
	}
	var servers []iceServer
	for _, server := range result.Servers {
		if server.Username == "" || server.Credential == "" {
			continue
		}
		urls := []string{}
		for _, url := range server.URLs {
			if strings.HasPrefix(url, "turn:") || strings.HasPrefix(url, "turns:") {
				urls = append(urls, url)
			}
		}
		if len(urls) > 0 {
			server.URLs = urls
			servers = append(servers, server)
		}
	}
	return servers
}
