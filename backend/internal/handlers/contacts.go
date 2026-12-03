package handlers

import (
	"strconv"

	"github.com/gin-gonic/gin"

	"github.com/kigalicarstrader/backend/internal/utils"
)

// RecordSiteContact logs a call or WhatsApp tap from any page. It is public and
// deliberately quiet: tracking must never break the tap it records.
func (h *Handler) RecordSiteContact(c *gin.Context) {
	var req struct {
		Channel   string `json:"channel" binding:"required"`
		Path      string `json:"path"`
		VehicleID string `json:"vehicleId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		utils.InvalidInput(c, "Channel is required")
		return
	}
	if err := h.Svc.RecordSiteContact(c.Request.Context(), req.Channel, req.Path, req.VehicleID, optionalUser(c)); err != nil {
		fail(c, err)
		return
	}
	utils.Created(c, gin.H{"recorded": true})
}

// ContactEvents lists the calls and WhatsApp taps for the admin tracker.
func (h *Handler) ContactEvents(c *gin.Context) {
	limit, _ := strconv.ParseInt(c.DefaultQuery("limit", "100"), 10, 64)
	events, stats, err := h.Svc.ContactEvents(c.Request.Context(), limit)
	if err != nil {
		fail(c, err)
		return
	}
	utils.OK(c, gin.H{"items": events, "stats": stats})
}
