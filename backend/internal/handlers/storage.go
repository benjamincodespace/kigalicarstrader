package handlers

import (
	"net/url"
	"strings"

	"github.com/gin-gonic/gin"

	"github.com/kigalicarstrader/backend/internal/utils"
)

// B2StorageCheck tells an administrator whether image uploads work and whether
// photos still cost the API bandwidth: which of the API's B2 variables are set
// (never their values), whether the host a signed upload points at resolves,
// what one real test write to the bucket returns, whether a probe photo is
// readable straight from the public address, and what the bucket answers to the
// CORS preflight a browser sends before uploading a photo itself.
func (h *Handler) B2StorageCheck(c *gin.Context) {
	// The admin page names its own origin, because the API is reached through
	// the site's proxy and so cannot see it. The Origin header is the same
	// answer when the browser sends one.
	origin := siteOrigin(c.Query("origin"))
	if origin == "" {
		origin = siteOrigin(c.GetHeader("Origin"))
	}
	if origin == "" && h.Cfg != nil && len(h.Cfg.FrontendURLs) > 0 {
		origin = siteOrigin(h.Cfg.FrontendURLs[0])
	}
	utils.OK(c, h.Svc.B2.Diagnose(c.Request.Context(), origin))
}

// siteOrigin keeps only a plain http(s) origin. The value is echoed into one
// CORS preflight against the bucket, so anything that is not an origin is
// ignored rather than forwarded.
func siteOrigin(raw string) string {
	parsed, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || parsed.Host == "" {
		return ""
	}
	if parsed.Scheme != "http" && parsed.Scheme != "https" {
		return ""
	}
	return parsed.Scheme + "://" + parsed.Host
}
