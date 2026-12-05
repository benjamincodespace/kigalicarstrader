package handlers

import (
	"github.com/gin-gonic/gin"

	"github.com/kigalicarstrader/backend/internal/utils"
)

// Videos lists the external video links the administrator saved. Buyers watch
// the same list from the Shorts tab.
func (h *Handler) Videos(c *gin.Context) {
	videos, err := h.Svc.ListVideos(c.Request.Context())
	if err != nil {
		fail(c, err)
		return
	}
	utils.OK(c, videos)
}

// CreateVideo saves a YouTube, TikTok, Instagram, Facebook, X or Vimeo link.
// Only the link is stored, never the video file.
func (h *Handler) CreateVideo(c *gin.Context) {
	var in struct {
		Title       string `json:"title"`
		URL         string `json:"url"`
		PlaybackURL string `json:"playbackUrl"`
	}
	if err := c.ShouldBindJSON(&in); err != nil {
		utils.InvalidInput(c, "Paste a video link")
		return
	}
	video, err := h.Svc.CreateVideo(c.Request.Context(), in.Title, in.URL, in.PlaybackURL, currentUser(c))
	if err != nil {
		fail(c, err)
		return
	}
	utils.Created(c, video)
}

// DeleteVideo removes one saved link.
func (h *Handler) DeleteVideo(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	if err := h.Svc.DeleteVideo(c.Request.Context(), id); err != nil {
		fail(c, err)
		return
	}
	utils.OK(c, gin.H{"deleted": true})
}
