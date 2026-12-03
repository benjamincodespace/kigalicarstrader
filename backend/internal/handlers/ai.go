package handlers

import (
	"errors"
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/kigalicarstrader/backend/internal/services"
	"github.com/kigalicarstrader/backend/internal/utils"
)

// ParseListingDraft turns a pasted car advert into the Add-a-car fields. The
// Gemini key lives in the API environment; the browser never sees it.
func (h *Handler) ParseListingDraft(c *gin.Context) {
	var req struct {
		Text string `json:"text"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		utils.InvalidInput(c, "Paste the car advert first")
		return
	}
	draft, err := h.Svc.ParseListingDraft(c.Request.Context(), req.Text)
	if err != nil {
		switch {
		case errors.Is(err, services.ErrDisabled):
			utils.Fail(c, http.StatusServiceUnavailable, "ai_not_configured", "The AI helper is not configured on this server (GEMINI_API_KEY)")
		case errors.Is(err, services.ErrInvalid):
			utils.InvalidInput(c, "That text could not be read as a car advert")
		default:
			utils.Fail(c, http.StatusBadGateway, "ai_failed", "The AI helper could not read that text. Try again or fill the form by hand.")
		}
		return
	}
	utils.OK(c, draft)
}
