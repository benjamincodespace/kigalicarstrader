package handlers

import (
	"net/http"

	"github.com/gin-gonic/gin"
	"go.mongodb.org/mongo-driver/bson/primitive"

	"github.com/kigalicarstrader/backend/internal/models"
	"github.com/kigalicarstrader/backend/internal/utils"
)

func (h *Handler) Conversations(c *gin.Context) {
	page, pageSize := pageParams(c)
	items, total, err := h.Svc.Conversations(c.Request.Context(), currentUser(c), page, pageSize)
	if err != nil {
		utils.Internal(c)
		return
	}
	utils.Paged(c, items, page, pageSize, total)
}

// PublicUsers lists registered members so anybody can start a chat with them.
func (h *Handler) PublicUsers(c *gin.Context) {
	page, pageSize := pageParams(c)
	users, total, err := h.Svc.PublicUsers(c.Request.Context(), currentUser(c), page, pageSize, c.Query("q"))
	if err != nil {
		utils.Internal(c)
		return
	}
	out := make([]models.PublicUser, 0, len(users))
	for i := range users {
		p := users[i].ToPublic(false)
		p.Email = ""
		out = append(out, p)
	}
	utils.Paged(c, out, page, pageSize, total)
}

func (h *Handler) CreateConversation(c *gin.Context) {
	var req struct {
		VehicleID string `json:"vehicleId"`
		UserID    string `json:"userId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		utils.InvalidInput(c, "Choose a car or a member to chat with")
		return
	}

	// A direct chat with a member, with or without a listing behind it.
	if req.UserID != "" {
		other, ok := utils.ObjectID(req.UserID)
		if !ok {
			utils.InvalidInput(c, "Invalid userId")
			return
		}
		conv, err := h.Svc.StartConversationWithUser(c.Request.Context(), currentUser(c), other)
		if err != nil {
			fail(c, err)
			return
		}
		utils.Created(c, conv)
		return
	}

	if req.VehicleID == "" {
		utils.InvalidInput(c, "vehicleId or userId is required")
		return
	}
	vehicleID, ok := utils.ObjectID(req.VehicleID)
	if !ok {
		utils.InvalidInput(c, "Invalid vehicleId")
		return
	}
	conv, err := h.Svc.StartConversation(c.Request.Context(), currentUser(c), vehicleID)
	if err != nil {
		fail(c, err)
		return
	}
	utils.Created(c, conv)
}

func (h *Handler) ConversationMessages(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	page, pageSize := pageParams(c)
	items, total, err := h.Svc.Messages(c.Request.Context(), id, currentUser(c), page, pageSize)
	if err != nil {
		fail(c, err)
		return
	}
	utils.Paged(c, items, page, pageSize, total)
}

func (h *Handler) SendMessage(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	var req struct {
		Body string `json:"body" binding:"required,max=4000"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		utils.InvalidInput(c, "Write a message first")
		return
	}
	msg, participants, err := h.Svc.SendMessage(c.Request.Context(), id, currentUser(c), req.Body)
	if err != nil {
		fail(c, err)
		return
	}
	h.broadcastToParticipants(participants, currentUser(c), map[string]interface{}{
		"type": "message",
		"payload": gin.H{
			"conversationId": id.Hex(),
			"message":        msg,
		},
	})
	utils.Created(c, msg)
}

func (h *Handler) MarkConversationRead(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	updated, err := h.Svc.MarkConversationRead(c.Request.Context(), id, currentUser(c))
	if err != nil {
		fail(c, err)
		return
	}
	if participants, err := h.Svc.Participants(c.Request.Context(), id, currentUser(c)); err == nil {
		h.broadcastToParticipants(participants, currentUser(c), map[string]interface{}{
			"type": "read",
			"payload": gin.H{
				"conversationId": id.Hex(),
				"userId":         currentUser(c).Hex(),
			},
		})
	}
	utils.OK(c, gin.H{"updated": updated})
}

func (h *Handler) broadcastToParticipants(participants []primitive.ObjectID, except primitive.ObjectID, payload interface{}) {
	for _, p := range participants {
		if p == except {
			continue
		}
		h.Hub.SendToUser(p.Hex(), payload)
	}
}

var _ = http.StatusOK
