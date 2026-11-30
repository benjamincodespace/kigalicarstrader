package handlers

import (
	"context"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"go.mongodb.org/mongo-driver/bson/primitive"

	"github.com/kigalicarstrader/backend/internal/utils"
	"github.com/kigalicarstrader/backend/internal/websocket"
)

// Connect authenticates the short-lived ticket, upgrades the connection and
// routes typing, read receipts and instant messages between the two members of
// a conversation only.
func (h *Handler) Connect(c *gin.Context) {
	raw := strings.TrimSpace(c.Query("ticket"))
	if raw == "" {
		raw = strings.TrimPrefix(c.GetHeader("Authorization"), "Bearer ")
	}
	claims, err := utils.ParseToken(h.Cfg.JWTSecret, raw)
	if err != nil || claims.Scope != utils.ScopeWS {
		utils.Unauthorized(c, "Invalid realtime ticket")
		return
	}

	client, err := h.Hub.Serve(c.Writer, c.Request, claims.UserID, h.Cfg.FrontendURLs)
	if err != nil {
		return
	}

	self, _ := primitive.ObjectIDFromHex(claims.UserID)
	if peers, err := h.Svc.Peers(c.Request.Context(), self); err == nil {
		for _, peer := range peers {
			h.Hub.SendToUser(peer.Hex(), map[string]interface{}{
				"type":    "presence",
				"payload": gin.H{"userId": claims.UserID, "online": true},
			})
			// Tell the new socket who is already online, so the client does not
			// have to wait for the next connect/disconnect event.
			client.Send(map[string]interface{}{
				"type":    "presence",
				"payload": gin.H{"userId": peer.Hex(), "online": h.Hub.Online(peer.Hex())},
			})
		}
	}

	client.OnMessage = func(cl *websocket.Client, in websocket.Inbound) {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()

		convID, ok := utils.ObjectID(in.ConversationID)
		if !ok {
			return
		}
		participants, err := h.Svc.Participants(ctx, convID, self)
		if err != nil {
			cl.Send(map[string]interface{}{"type": "error", "payload": gin.H{"message": "Conversation not found"}})
			return
		}

		switch in.Type {
		case "typing":
			for _, p := range participants {
				if p == self {
					continue
				}
				h.Hub.SendToUser(p.Hex(), map[string]interface{}{
					"type":    "typing",
					"payload": gin.H{"conversationId": convID.Hex(), "userId": claims.UserID, "typing": true},
				})
			}
		case "read":
			if in.MessageID != "" {
				if msgID, ok := utils.ObjectID(in.MessageID); ok {
					_ = h.Svc.MarkMessageRead(ctx, msgID, self)
					for _, p := range participants {
						if p == self {
							continue
						}
						h.Hub.SendToUser(p.Hex(), map[string]interface{}{
							"type": "read",
							"payload": gin.H{
								"conversationId": convID.Hex(),
								"messageId":      in.MessageID,
								"userId":         claims.UserID,
							},
						})
					}
				}
			}
		case "message":
			msg, participants, err := h.Svc.SendMessage(ctx, convID, self, in.Body)
			if err != nil {
				cl.Send(map[string]interface{}{"type": "error", "payload": gin.H{"message": "Message could not be delivered"}})
				return
			}
			for _, p := range participants {
				h.Hub.SendToUser(p.Hex(), map[string]interface{}{
					"type": "message",
					"payload": gin.H{
						"conversationId": convID.Hex(),
						"message":        msg,
					},
				})
			}
		}
	}

	client.OnClose = func(cl *websocket.Client) {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		// ReadPump removes this socket before OnClose runs, so a still-online user
		// here means another tab is open and the contact is not offline yet.
		if h.Hub.Online(claims.UserID) {
			return
		}
		if peers, err := h.Svc.Peers(ctx, self); err == nil {
			for _, peer := range peers {
				h.Hub.SendToUser(peer.Hex(), map[string]interface{}{
					"type":    "presence",
					"payload": gin.H{"userId": claims.UserID, "online": false},
				})
			}
		}
	}

	go client.WritePump()
	client.ReadPump()
}
