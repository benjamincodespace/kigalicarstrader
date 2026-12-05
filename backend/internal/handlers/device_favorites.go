package handlers

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"

	"github.com/kigalicarstrader/backend/internal/services"
	"github.com/kigalicarstrader/backend/internal/utils"
)

// deviceCookie groups one browser's saved cars while the visitor has no
// account. It carries a random uuid the API mints, never anything about the
// person, and it is the only thing that scopes the list.
const deviceCookie = "kct_device"

const deviceCookieMaxAge = 60 * 60 * 24 * 365

// ListDeviceFavorites returns the cars saved in this browser, newest first.
func (h *Handler) ListDeviceFavorites(c *gin.Context) {
	deviceID := h.ensureDeviceCookie(c)
	c.Header("Cache-Control", "no-store")
	saved, err := h.Svc.ListDeviceFavorites(c.Request.Context(), deviceID)
	if err != nil {
		utils.Fail(c, http.StatusServiceUnavailable, "favorites_unavailable",
			"Your saved cars could not be loaded. Try again in a moment.")
		return
	}
	utils.OK(c, gin.H{"favorites": saved})
}

// CreateDeviceFavorite saves (or refreshes) one listing card for this browser.
func (h *Handler) CreateDeviceFavorite(c *gin.Context) {
	deviceID := h.ensureDeviceCookie(c)
	c.Header("Cache-Control", "no-store")

	var body struct {
		Vehicle json.RawMessage `json:"vehicle"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		utils.InvalidInput(c, "Send the car you want to save as JSON.")
		return
	}

	err := h.Svc.SaveDeviceFavorite(c.Request.Context(), deviceID, body.Vehicle)
	if errors.Is(err, services.ErrFavoriteVehicle) {
		utils.InvalidInput(c, "That car is missing its id, make, model, year, price or photos.")
		return
	}
	if err != nil {
		utils.Fail(c, http.StatusServiceUnavailable, "favorites_unavailable",
			"Your favourite could not be saved. Try again in a moment.")
		return
	}
	utils.OK(c, gin.H{"favorite": true})
}

// RemoveDeviceFavorite unsaves one car for this browser.
func (h *Handler) RemoveDeviceFavorite(c *gin.Context) {
	deviceID := h.ensureDeviceCookie(c)
	c.Header("Cache-Control", "no-store")
	vehicleID := strings.TrimSpace(c.Query("vehicleId"))
	if vehicleID == "" {
		utils.InvalidInput(c, "Which car should be removed? Pass vehicleId.")
		return
	}
	if _, err := h.Svc.RemoveDeviceFavorite(c.Request.Context(), deviceID, vehicleID); err != nil {
		utils.Fail(c, http.StatusServiceUnavailable, "favorites_unavailable",
			"That favourite could not be removed. Try again in a moment.")
		return
	}
	utils.OK(c, gin.H{"favorite": false})
}

// ensureDeviceCookie reads the browser's id, minting and setting one when it is
// missing or malformed. The attributes match what the site has always used:
// httpOnly, lax, a year, and Secure in production.
func (h *Handler) ensureDeviceCookie(c *gin.Context) string {
	if existing, err := c.Cookie(deviceCookie); err == nil && services.ValidDeviceID(existing) {
		return existing
	}
	id, err := newDeviceID()
	if err != nil {
		// A read-only request without a usable id has nothing saved yet.
		return ""
	}
	secure := false
	if h.Cfg != nil {
		secure = h.Cfg.IsProduction()
	}
	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie(deviceCookie, id, deviceCookieMaxAge, "/", "", secure, true)
	return id
}

func newDeviceID() (string, error) {
	buf := make([]byte, 16)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	buf[6] = (buf[6] & 0x0f) | 0x40 // version 4
	buf[8] = (buf[8] & 0x3f) | 0x80 // variant
	hexed := hex.EncodeToString(buf)
	return hexed[0:8] + "-" + hexed[8:12] + "-" + hexed[12:16] + "-" + hexed[16:20] + "-" + hexed[20:32], nil
}
