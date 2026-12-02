package handlers

import (
	"strings"

	"github.com/gin-gonic/gin"

	"github.com/kigalicarstrader/backend/internal/utils"
)

// Connect authenticates the short-lived ticket and upgrades the connection.
// The socket is server-to-client only: it pushes notification frames.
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

	go client.WritePump()
	client.ReadPump()
}
