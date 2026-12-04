package handlers

import (
	"errors"
	"fmt"
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/kigalicarstrader/backend/internal/services"
	"github.com/kigalicarstrader/backend/internal/utils"
)

// maxAdvertBytes caps the request body so a huge paste cannot be used to waste
// memory or quota.
const maxAdvertBytes = 16 << 10

// ParseListingDraft turns a pasted car advert into the Add-a-car fields. The
// Gemini key lives in the API environment; the browser never sees it. Junk text
// is refused locally, before a request is spent, and every failure says what the
// admin can do next.
func (h *Handler) ParseListingDraft(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxAdvertBytes)

	var req struct {
		Text string `json:"text"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		utils.InvalidInput(c, "Paste the car advert in the box (up to 4000 characters) and try again")
		return
	}
	draft, err := h.Svc.ParseListingDraft(c.Request.Context(), req.Text)
	if err != nil {
		switch {
		case errors.Is(err, services.ErrDisabled):
			utils.Fail(
				c,
				http.StatusServiceUnavailable,
				"ai_not_configured",
				"AI auto-fill is switched off on this server. Ask the site owner to set GEMINI_API_KEY on the API, or fill the form by hand.",
			)
		case errors.Is(err, services.ErrNotAdvert):
			utils.Fail(
				c,
				http.StatusUnprocessableEntity,
				"not_a_car_advert",
				"That text does not look like a car advert. Paste the car's details (brand, model, year, fuel or price), or fill the form by hand.",
			)
		case errors.Is(err, services.ErrTimeout):
			utils.Fail(
				c,
				http.StatusGatewayTimeout,
				"ai_timeout",
				"Gemini took too long to answer. Try once more in a moment, or fill the form by hand.",
			)
		case errors.Is(err, services.ErrInvalid):
			utils.Fail(
				c,
				http.StatusUnprocessableEntity,
				"ai_unreadable",
				"The advert could not be turned into fields. Check the text and try once more, or fill the form by hand.",
			)
		default:
			message := "Could not reach Gemini. Try once more; if it keeps failing, fill the form by hand."
			var geminiErr *services.GeminiError
			if errors.As(err, &geminiErr) {
				message = fmt.Sprintf(
					"Gemini refused the request (%d: %s). Check GEMINI_API_KEY and GEMINI_MODEL on the API, or fill the form by hand.",
					geminiErr.Status,
					geminiErr.Detail,
				)
			}
			utils.Fail(c, http.StatusBadGateway, "ai_failed", message)
		}
		return
	}
	utils.OK(c, draft)
}
