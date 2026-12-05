package handlers

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"go.mongodb.org/mongo-driver/bson/primitive"

	"github.com/kigalicarstrader/backend/internal/services"
	"github.com/kigalicarstrader/backend/internal/utils"
)

const sessionCookie = "kct_token"

func (h *Handler) setSession(c *gin.Context, token string) {
	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie(sessionCookie, token, int(h.Cfg.JWTTTL.Seconds()), "/", "", h.secureCookie(c), true)
}

func (h *Handler) clearSession(c *gin.Context) {
	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie(sessionCookie, "", -1, "/", "", h.secureCookie(c), true)
}

// secureCookie marks the session cookie Secure whenever the browser reached the
// site over HTTPS — directly (TLS) or through the Next.js proxy, which forwards
// X-Forwarded-Proto — so the flag no longer depends on APP_ENV being set right.
// A production deploy behind a proxy that drops the header still gets it.
func (h *Handler) secureCookie(c *gin.Context) bool {
	if c.Request.TLS != nil {
		return true
	}
	if strings.EqualFold(strings.TrimSpace(c.GetHeader("X-Forwarded-Proto")), "https") {
		return true
	}
	return h.Cfg.IsProduction()
}

// Signup is closed to the public: accounts are created by an administrator
// from the admin console, so a visitor can never register.
func (h *Handler) Signup(c *gin.Context) {
	utils.Fail(c, http.StatusForbidden, "signup_disabled", "Accounts are created by the Kigali Car's Trade administrator")
}

// Register creates an administrator account. It is the only public sign-up and
// needs the ADMIN_SUPER_KEY configured in the API environment.
func (h *Handler) Register(c *gin.Context) {
	var req struct {
		Name     string `json:"name" binding:"required,min=2,max=80"`
		Phone    string `json:"phone" binding:"required"`
		Password string `json:"password" binding:"required,min=8,max=100"`
		SuperKey string `json:"superKey" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		utils.InvalidInput(c, "Name, phone number, a password of at least 8 characters and the super key are required")
		return
	}
	session, err := h.Svc.RegisterAdmin(c.Request.Context(), req.Name, req.Phone, req.Password, req.SuperKey)
	if err != nil {
		switch {
		case errors.Is(err, services.ErrDisabled):
			utils.Fail(c, http.StatusServiceUnavailable, "registration_disabled", "Administrator registration is not configured on this server")
		case errors.Is(err, services.ErrSuperKey):
			utils.Fail(c, http.StatusForbidden, "invalid_super_key", "That super key is not valid")
		default:
			fail(c, err)
		}
		return
	}
	h.setSession(c, session.Token)
	utils.Created(c, session)
}

// AdminCreateUser adds an account (seller or admin) from the admin console.
func (h *Handler) AdminCreateUser(c *gin.Context) {
	var req struct {
		Name     string `json:"name" binding:"required,min=2,max=80"`
		Phone    string `json:"phone" binding:"required"`
		Password string `json:"password" binding:"required,min=8,max=100"`
		Role     string `json:"role"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		utils.InvalidInput(c, "Name, phone number and a password of at least 8 characters are required")
		return
	}
	u, err := h.Svc.CreateAccount(c.Request.Context(), req.Name, req.Phone, req.Password, req.Role)
	if err != nil {
		fail(c, err)
		return
	}
	utils.Created(c, u.ToPublic(true))
}

type loginRequest struct {
	Phone    string `json:"phone" binding:"required"`
	Password string `json:"password" binding:"required"`
}

func (h *Handler) Login(c *gin.Context) {
	var req loginRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		utils.InvalidInput(c, "Phone number and password are required")
		return
	}
	session, err := h.Svc.LogIn(c.Request.Context(), req.Phone, req.Password)
	if err != nil {
		if err == services.ErrInvalid {
			utils.Fail(c, http.StatusUnauthorized, "invalid_credentials", "Wrong phone number or password")
			return
		}
		if err == services.ErrForbidden {
			utils.Fail(c, http.StatusForbidden, "admin_only", "Only administrators can sign in")
			return
		}
		fail(c, err)
		return
	}
	h.setSession(c, session.Token)
	utils.OK(c, session)
}

func (h *Handler) Logout(c *gin.Context) {
	h.clearSession(c)
	utils.OK(c, gin.H{"message": "Signed out"})
}

func (h *Handler) Me(c *gin.Context) {
	u, err := h.Svc.Me(c.Request.Context(), currentUser(c))
	if err != nil {
		fail(c, err)
		return
	}
	utils.OK(c, u.ToPublic(true))
}

func (h *Handler) PublicUser(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	u, err := h.Svc.Me(c.Request.Context(), id)
	if err != nil {
		fail(c, err)
		return
	}
	// A seller's phone is the marketplace contact number and is already shown
	// on every listing, so the public profile exposes it too. The email address
	// stays private.
	utils.OK(c, u.ToPublicListing())
}

func (h *Handler) UpdateMe(c *gin.Context) {
	var in services.ProfileUpdate
	if err := c.ShouldBindJSON(&in); err != nil {
		utils.InvalidInput(c, "Invalid profile payload")
		return
	}
	u, err := h.Svc.UpdateProfile(c.Request.Context(), currentUser(c), in)
	if err != nil {
		fail(c, err)
		return
	}
	utils.OK(c, u.ToPublic(true))
}

func (h *Handler) ForgotPassword(c *gin.Context) {
	var req struct {
		Phone string `json:"phone" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		utils.InvalidInput(c, "Phone number is required")
		return
	}
	token, err := h.Svc.RequestPasswordReset(c.Request.Context(), req.Phone)
	if err != nil {
		utils.Internal(c)
		return
	}
	body := gin.H{"message": "If that number has an account, reset instructions were created."}
	if token != "" {
		// Development only: no email provider is configured in this project.
		body["resetToken"] = token
	}
	c.JSON(http.StatusAccepted, utils.Envelope{Success: true, Data: body})
}

func (h *Handler) ResetPassword(c *gin.Context) {
	var req struct {
		Token    string `json:"token" binding:"required"`
		Password string `json:"password" binding:"required,min=8,max=100"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		utils.InvalidInput(c, "A reset token and a password of at least 8 characters are required")
		return
	}
	if err := h.Svc.ResetPassword(c.Request.Context(), req.Token, req.Password); err != nil {
		if err == services.ErrInvalid {
			utils.InvalidInput(c, "This reset link is invalid or has expired")
			return
		}
		utils.Internal(c)
		return
	}
	utils.OK(c, gin.H{"message": "Password updated"})
}

// WSTicket issues a short-lived token for the realtime handshake.
func (h *Handler) WSTicket(c *gin.Context) {
	token, expires, err := h.Svc.WSTicket(c.Request.Context(), currentUser(c))
	if err != nil {
		fail(c, err)
		return
	}
	utils.OK(c, gin.H{"ticket": token, "expiresAt": expires.Format(time.RFC3339)})
}

func (h *Handler) UnreadCounts(c *gin.Context) {
	notifications, err := h.Svc.UnreadCounts(c.Request.Context(), currentUser(c))
	if err != nil {
		utils.Internal(c)
		return
	}
	utils.OK(c, gin.H{"notifications": notifications})
}

var _ = primitive.NilObjectID
