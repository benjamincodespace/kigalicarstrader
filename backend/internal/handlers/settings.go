package handlers

import (
	"github.com/gin-gonic/gin"

	"github.com/kigalicarstrader/backend/internal/models"
	"github.com/kigalicarstrader/backend/internal/utils"
)

// SiteSettings is public: the contact numbers and social links are shown on the
// marketplace itself.
func (h *Handler) SiteSettings(c *gin.Context) {
	settings, err := h.Svc.SiteSettings(c.Request.Context())
	if err != nil {
		fail(c, err)
		return
	}
	utils.OK(c, settings)
}

// UpdateSiteSettings lets the administrator change the numbers visitors call or
// message and the social profiles linked from the site.
func (h *Handler) UpdateSiteSettings(c *gin.Context) {
	var in models.SiteSettings
	if err := c.ShouldBindJSON(&in); err != nil {
		utils.InvalidInput(c, "Contacts and social links are not valid")
		return
	}
	settings, err := h.Svc.UpdateSiteSettings(c.Request.Context(), in)
	if err != nil {
		fail(c, err)
		return
	}
	utils.OK(c, settings)
}
