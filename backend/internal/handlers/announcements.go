package handlers

import (
	"github.com/gin-gonic/gin"

	"github.com/kigalicarstrader/backend/internal/utils"
)

// Announcements lists the posts the administrator published, newest first.
// Visitors read the same list on the home page.
func (h *Handler) Announcements(c *gin.Context) {
	items, err := h.Svc.ListAnnouncements(c.Request.Context())
	if err != nil {
		fail(c, err)
		return
	}
	utils.OK(c, items)
}

// CreateAnnouncement publishes a text-only post, or a post with one photo.
func (h *Handler) CreateAnnouncement(c *gin.Context) {
	var in struct {
		Text          string `json:"text"`
		ImageURL      string `json:"imageUrl"`
		ImagePublicID string `json:"imagePublicId"`
	}
	if err := c.ShouldBindJSON(&in); err != nil {
		utils.InvalidInput(c, "Write the announcement first")
		return
	}
	announcement, err := h.Svc.CreateAnnouncement(
		c.Request.Context(), in.Text, in.ImageURL, in.ImagePublicID, currentUser(c),
	)
	if err != nil {
		fail(c, err)
		return
	}
	utils.Created(c, announcement)
}

// DeleteAnnouncement removes one post and its photo.
func (h *Handler) DeleteAnnouncement(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	if err := h.Svc.DeleteAnnouncement(c.Request.Context(), id); err != nil {
		fail(c, err)
		return
	}
	utils.OK(c, gin.H{"deleted": true})
}
