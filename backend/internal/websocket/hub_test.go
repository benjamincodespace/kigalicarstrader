package websocket

import (
	"encoding/json"
	"testing"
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
	if originAllowed("http://evil.example", []string{"http://localhost:3000"}) {
		t.Fatal("expected origin to be rejected")
	}
	// A trailing slash in FRONTEND_URL must not reject the browser's origin.
	if !originAllowed("https://cars-trader.vercel.app", []string{"https://cars-trader.vercel.app/"}) {
		t.Fatal("expected trailing slash to be ignored")
	}
}
