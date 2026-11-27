package middleware

import (
	"strings"

	"github.com/gin-gonic/gin"

	"github.com/kigalicarstrader/backend/internal/utils"
)

const (
	CtxUserID = "userID"
	CtxRole   = "role"
)

// Auth validates the session JWT from the Authorization header or the
// httpOnly session cookie and stores the identity in the request context.
func Auth(secret string) gin.HandlerFunc {
	return func(c *gin.Context) {
		token := bearer(c)
		if token == "" {
			token, _ = c.Cookie("kct_token")
		}
		if token == "" {
			utils.Unauthorized(c, "Sign in to continue")
			return
		}
		claims, err := utils.ParseToken(secret, token)
		if err != nil {
			utils.Unauthorized(c, "Your session has expired. Please sign in again.")
			return
		}
		if claims.Scope != "" && claims.Scope != utils.ScopeSession {
			utils.Unauthorized(c, "Invalid session token")
			return
		}
		c.Set(CtxUserID, claims.UserID)
		c.Set(CtxRole, claims.Role)
		c.Next()
	}
}

// OptionalAuth attaches the identity when a valid token is present but never
// rejects anonymous callers (used by public vehicle browsing).
func OptionalAuth(secret string) gin.HandlerFunc {
	return func(c *gin.Context) {
		token := bearer(c)
		if token == "" {
			token, _ = c.Cookie("kct_token")
		}
		if token != "" {
			if claims, err := utils.ParseToken(secret, token); err == nil && claims.Scope == utils.ScopeSession {
				c.Set(CtxUserID, claims.UserID)
				c.Set(CtxRole, claims.Role)
			}
		}
		c.Next()
	}
}

// RequireRole guards admin routes.
func RequireRole(role string) gin.HandlerFunc {
	return func(c *gin.Context) {
		if c.GetString(CtxRole) != role {
			utils.Forbidden(c)
			return
		}
		c.Next()
	}
}

func bearer(c *gin.Context) string {
	h := c.GetHeader("Authorization")
	if len(h) > 7 && strings.EqualFold(h[:7], "Bearer ") {
		return strings.TrimSpace(h[7:])
	}
	return ""
}
