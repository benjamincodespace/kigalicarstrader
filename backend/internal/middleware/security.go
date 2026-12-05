package middleware

import (
	"context"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/kigalicarstrader/backend/internal/utils"
)

// CORS allows the configured frontend origins with credentials so the httpOnly
// session cookie can be used by the Next.js app.
func CORS(allowed []string) gin.HandlerFunc {
	set := make(map[string]bool, len(allowed))
	for _, o := range allowed {
		set[o] = true
	}
	return func(c *gin.Context) {
		origin := c.GetHeader("Origin")
		if origin != "" && set[origin] {
			c.Header("Access-Control-Allow-Origin", origin)
			c.Header("Vary", "Origin")
			c.Header("Access-Control-Allow-Credentials", "true")
			c.Header("Access-Control-Allow-Methods", "GET, POST, PATCH, PUT, DELETE, OPTIONS")
			c.Header("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Requested-With")
			c.Header("Access-Control-Max-Age", "600")
		}
		if c.Request.Method == "OPTIONS" {
			c.AbortWithStatus(204)
			return
		}
		c.Next()
	}
}

// Security attaches hardened response headers.
func Security() gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Header("X-Content-Type-Options", "nosniff")
		c.Header("X-Frame-Options", "DENY")
		c.Header("Referrer-Policy", "strict-origin-when-cross-origin")
		c.Header("X-XSS-Protection", "0")
		c.Header("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
		c.Header("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
		if c.Request.TLS != nil {
			c.Header("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
		}
		c.Next()
	}
}

// Timeout gives every handler a deadline that also cancels its MongoDB calls.
// Without it a slow database holds a request (and a pooled connection) until
// the server's write timeout, so a burst of traffic piles up instead of
// failing fast with a retryable response.
func Timeout(d time.Duration, perRoute ...map[string]time.Duration) gin.HandlerFunc {
	return func(c *gin.Context) {
		deadline := d
		for _, overrides := range perRoute {
			if override, ok := overrides[c.FullPath()]; ok {
				deadline = override
			}
		}
		if deadline <= 0 {
			c.Next()
			return
		}
		ctx, cancel := context.WithTimeout(c.Request.Context(), deadline)
		defer cancel()
		c.Request = c.Request.WithContext(ctx)
		c.Next()
		// A handler that ran past the deadline may already have written a
		// response; only answer for it when nothing was sent.
		if ctx.Err() == context.DeadlineExceeded && !c.Writer.Written() {
			utils.Fail(c, http.StatusServiceUnavailable, "timeout", "The server is busy. Please try again.")
		}
	}
}
