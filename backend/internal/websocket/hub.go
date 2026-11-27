package websocket

import (
	"log"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

const (
	writeWait      = 10 * time.Second
	pongWait       = 60 * time.Second
	pingPeriod     = (pongWait * 9) / 10
	maxMessageSize = 8 << 10
	sendBuffer     = 32
)

// Hub tracks live connections per user so events can be routed to the right
// account only.
type Hub struct {
	mu      sync.RWMutex
	clients map[string]map[*Client]bool
}

func NewHub() *Hub {
	return &Hub{clients: make(map[string]map[*Client]bool)}
}

// Add registers a client; it is safe to have several tabs open.
func (h *Hub) Add(c *Client) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.clients[c.UserID] == nil {
		h.clients[c.UserID] = make(map[*Client]bool)
	}
	h.clients[c.UserID][c] = true
}

func (h *Hub) Remove(c *Client) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if set, ok := h.clients[c.UserID]; ok {
		if _, exists := set[c]; exists {
			delete(set, c)
			close(c.send)
		}
		if len(set) == 0 {
			delete(h.clients, c.UserID)
		}
	}
}

// SendToUser delivers a payload to every connection of one account.
func (h *Hub) SendToUser(userID string, payload interface{}) bool {
	h.mu.RLock()
	defer h.mu.RUnlock()
	set := h.clients[userID]
	if len(set) == 0 {
		return false
	}
	msg, err := marshal(payload)
	if err != nil {
		return false
	}
	delivered := false
	for c := range set {
		select {
		case c.send <- msg:
			delivered = true
		default:
			// Slow consumer: drop this connection rather than block the hub.
			log.Printf("websocket: dropping slow client %s", userID)
			go h.Remove(c)
		}
	}
	return delivered
}

// Online reports whether a user has at least one live socket.
func (h *Hub) Online(userID string) bool {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return len(h.clients[userID]) > 0
}

// Client is a single authenticated socket.
type Client struct {
	Hub    *Hub
	UserID string
	Conn   *websocket.Conn
	send   chan []byte
	once   sync.Once

	// OnMessage receives decoded client frames (typing, read receipts, ...).
	OnMessage func(*Client, Inbound)
	// OnClose runs once when the socket goes away (presence updates).
	OnClose func(*Client)
}

// Inbound is a client -> server frame.
type Inbound struct {
	Type           string `json:"type"`
	ConversationID string `json:"conversationId,omitempty"`
	MessageID      string `json:"messageId,omitempty"`
	Body           string `json:"body,omitempty"`
}

var upgrader = websocket.Upgrader{
	ReadBufferSize:  4096,
	WriteBufferSize: 4096,
	CheckOrigin: func(r *http.Request) bool {
		// Origin is validated by the caller through AllowedOrigins.
		return true
	},
}

// Serve upgrades the request and starts the pumps. The caller must have already
// authenticated the ticket and set allowedOrigins.
func (h *Hub) Serve(w http.ResponseWriter, r *http.Request, userID string, allowedOrigins []string) (*Client, error) {
	origin := r.Header.Get("Origin")
	if origin != "" && !originAllowed(origin, allowedOrigins) {
		// Browsers always send Origin on a WebSocket handshake, so a stale
		// FRONTEND_URL rejects every socket while the proxied REST calls keep
		// working. Log it: this is the only place the mismatch is visible.
		log.Printf("websocket: rejected handshake from origin %q (FRONTEND_URL allows %v)", origin, allowedOrigins)
		http.Error(w, "origin not allowed", http.StatusForbidden)
		return nil, ErrOrigin
	}
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		return nil, err
	}
	c := &Client{Hub: h, UserID: userID, Conn: conn, send: make(chan []byte, sendBuffer)}
	h.Add(c)
	return c, nil
}

// ReadPump reads client frames until the socket closes or times out.
func (c *Client) ReadPump() {
	defer func() {
		c.Hub.Remove(c)
		c.Conn.Close()
		if c.OnClose != nil {
			c.OnClose(c)
		}
	}()
	c.Conn.SetReadLimit(maxMessageSize)
	_ = c.Conn.SetReadDeadline(time.Now().Add(pongWait))
	c.Conn.SetPongHandler(func(string) error {
		return c.Conn.SetReadDeadline(time.Now().Add(pongWait))
	})
	for {
		var in Inbound
		if err := c.Conn.ReadJSON(&in); err != nil {
			return
		}
		if c.OnMessage != nil {
			c.OnMessage(c, in)
		}
	}
}

// WritePump serialises writes and sends periodic pings.
func (c *Client) WritePump() {
	ticker := time.NewTicker(pingPeriod)
	defer func() {
		ticker.Stop()
		c.Conn.Close()
	}()
	for {
		select {
		case msg, ok := <-c.send:
			_ = c.Conn.SetWriteDeadline(time.Now().Add(writeWait))
			if !ok {
				_ = c.Conn.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}
			if err := c.Conn.WriteMessage(websocket.TextMessage, msg); err != nil {
				return
			}
		case <-ticker.C:
			_ = c.Conn.SetWriteDeadline(time.Now().Add(writeWait))
			if err := c.Conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}
		}
	}
}

// Send queues one event for this connection.
func (c *Client) Send(payload interface{}) {
	data, err := marshal(payload)
	if err != nil {
		return
	}
	select {
	case c.send <- data:
	default:
	}
}

func originAllowed(origin string, allowed []string) bool {
	want := normalizeOrigin(origin)
	for _, a := range allowed {
		if a == "*" {
			return true
		}
		if normalizeOrigin(a) == want {
			return true
		}
	}
	return false
}

// normalizeOrigin keeps the comparison insensitive to the spellings deployment
// configs drift on: letter case and a trailing slash.
func normalizeOrigin(v string) string {
	return strings.ToLower(strings.TrimRight(strings.TrimSpace(v), "/"))
}
