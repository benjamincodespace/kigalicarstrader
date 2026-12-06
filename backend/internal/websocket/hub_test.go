package websocket

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gorilla/websocket"
)

func TestSendToUserRoutesOnlyToThatUser(t *testing.T) {
	h := NewHub()
	alice := &Client{UserID: "alice", send: make(chan []byte, 4)}
	bob := &Client{UserID: "bob", send: make(chan []byte, 4)}
	h.Add(alice)
	h.Add(bob)

	if !h.SendToUser("alice", map[string]string{"type": "message"}) {
		t.Fatal("expected delivery to alice")
	}
	select {
	case raw := <-alice.send:
		var payload map[string]string
		if err := json.Unmarshal(raw, &payload); err != nil {
			t.Fatalf("decode: %v", err)
		}
		if payload["type"] != "message" {
			t.Fatalf("unexpected payload: %v", payload)
		}
	default:
		t.Fatal("alice received nothing")
	}
	select {
	case <-bob.send:
		t.Fatal("bob should not receive alice's event")
	default:
	}
	if h.SendToUser("carol", map[string]string{"type": "message"}) {
		t.Fatal("expected no delivery for offline user")
	}
}

func TestOnlineTracksConnections(t *testing.T) {
	h := NewHub()
	c := &Client{UserID: "alice", send: make(chan []byte, 4)}
	h.Add(c)
	if !h.Online("alice") {
		t.Fatal("alice should be online")
	}
	h.Remove(c)
	if h.Online("alice") {
		t.Fatal("alice should be offline")
	}
}

func TestOriginAllowed(t *testing.T) {
	if !originAllowed("http://localhost:3000", []string{"http://localhost:3000"}) {
		t.Fatal("expected allowed origin")
	}
	if !originAllowed("http://localhost:3000", []string{"*"}) {
		t.Fatal("expected wildcard to allow every origin")
	}
	if originAllowed("http://evil.example", []string{"http://localhost:3000"}) {
		t.Fatal("expected origin to miss the list")
	}
}

// A frontend origin missing from FRONTEND_URL used to fail the handshake with a
// 403, which the browser reports only as a closed socket, so the client
// reconnected forever. A valid ticket must connect from any origin.
func TestServeAcceptsAValidTicketFromAnUnlistedOrigin(t *testing.T) {
	hub := NewHub()
	release := make(chan struct{})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if _, err := hub.Serve(w, r, "alice", []string{"https://kigalicarstrader.com"}); err != nil {
			t.Errorf("Serve: %v", err)
			return
		}
		<-release
	}))
	defer srv.Close()
	defer close(release)

	header := http.Header{"Origin": []string{"https://cars-trader.vercel.app"}}
	conn, resp, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(srv.URL, "http")+"/api/v1/ws", header)
	if err != nil {
		t.Fatalf("dial: %v", err)
	}
	defer conn.Close()
	if resp.StatusCode != http.StatusSwitchingProtocols {
		t.Fatalf("status = %d, want %d", resp.StatusCode, http.StatusSwitchingProtocols)
	}
	if !hub.Online("alice") {
		t.Fatal("expected the connection to be registered")
	}
}
