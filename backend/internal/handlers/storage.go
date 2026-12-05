package handlers

import (
	"github.com/gin-gonic/gin"

	"github.com/kigalicarstrader/backend/internal/utils"
)

// B2StorageCheck tells an administrator why image uploads fail: which of the
// API's B2 variables are set (never their values), whether the host a signed
// upload points at resolves, and what one real test write to the bucket
// returns. A browser blocked by CORS never reaches the API, so this covers the
// server half only.
func (h *Handler) B2StorageCheck(c *gin.Context) {
	utils.OK(c, h.Svc.B2.Diagnose(c.Request.Context()))
}
