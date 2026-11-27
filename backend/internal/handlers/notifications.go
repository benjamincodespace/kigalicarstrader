package handlers

import (
	"github.com/gin-gonic/gin"

	"github.com/kigalicarstrader/backend/internal/models"
	"github.com/kigalicarstrader/backend/internal/utils"
)

func (h *Handler) DeleteNotification(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	deleted, err := h.Svc.DeleteNotification(c.Request.Context(), id, currentUser(c))
	if err != nil {
		utils.Internal(c)
		return
	}
	if !deleted {
		utils.NotFound(c, "Notification")
		return
	}
	utils.OK(c, gin.H{"deleted": true})
}

func (h *Handler) GetNotificationPreferences(c *gin.Context) {
	prefs, err := h.Svc.NotificationPreferences(c.Request.Context(), currentUser(c))
	if err != nil {
		fail(c, err)
		return
	}
	utils.OK(c, prefs)
}

func (h *Handler) UpdateNotificationPreferences(c *gin.Context) {
	var prefs models.NotificationPreferences
	if err := c.ShouldBindJSON(&prefs); err != nil {
		utils.InvalidInput(c, "Invalid notification preferences")
		return
	}
	saved, err := h.Svc.UpdateNotificationPreferences(c.Request.Context(), currentUser(c), prefs)
	if err != nil {
		fail(c, err)
		return
	}
	utils.OK(c, saved)
}

func (h *Handler) SavedSearches(c *gin.Context) {
	items, err := h.Svc.SavedSearches(c.Request.Context(), currentUser(c))
	if err != nil {
		utils.Internal(c)
		return
	}
	utils.OK(c, items)
}

func (h *Handler) CreateSavedSearch(c *gin.Context) {
	var req struct {
		Name   string            `json:"name" binding:"required,max=60"`
		Params map[string]string `json:"params" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		utils.InvalidInput(c, "Give the saved search a name")
		return
	}
	search, err := h.Svc.CreateSavedSearch(c.Request.Context(), currentUser(c), req.Name, req.Params)
	if err != nil {
		fail(c, err)
		return
	}
	utils.Created(c, search)
}

func (h *Handler) DeleteSavedSearch(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	if err := h.Svc.DeleteSavedSearch(c.Request.Context(), currentUser(c), id); err != nil {
		fail(c, err)
		return
	}
	utils.NoContent(c)
}

func (h *Handler) AdminSetUserVerified(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	var req struct {
		Verified bool `json:"verified"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		utils.InvalidInput(c, "verified is required")
		return
	}
	u, err := h.Svc.AdminSetUserVerified(c.Request.Context(), currentUser(c), id, req.Verified)
	if err != nil {
		fail(c, err)
		return
	}
	utils.OK(c, u.ToPublic(true))
}
