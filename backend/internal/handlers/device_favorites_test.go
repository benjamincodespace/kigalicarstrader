package handlers

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"

	"github.com/kigalicarstrader/backend/internal/config"
	"github.com/kigalicarstrader/backend/internal/services"
)

var uuidV4 = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`)

const existingDevice = "8f14e45f-ceea-467f-a1b6-1c0f2b5f9b0a"

// The routes are mounted exactly as the API mounts them. Every test below stops
// before the store is touched (bad input), so no database is needed.
func favouritesRouter(env string) *gin.Engine {
	gin.SetMode(gin.TestMode)
	cfg := &config.Config{Env: env}
	h := &Handler{Svc: &services.Service{Cfg: cfg}, Cfg: cfg}
	r := gin.New()
	r.POST("/device-favorites", h.CreateDeviceFavorite)
	r.DELETE("/device-favorites", h.RemoveDeviceFavorite)
	return r
}

func postFavorite(r http.Handler, body string, cookie string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodPost, "/device-favorites", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	if cookie != "" {
		req.AddCookie(&http.Cookie{Name: "kct_device", Value: cookie})
	}
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	return w
}

func setCookies(w *httptest.ResponseRecorder) []*http.Cookie {
	return w.Result().Cookies()
}

func TestDeviceFavoritesMintsTheDeviceCookie(t *testing.T) {
	w := postFavorite(favouritesRouter("development"), `{"vehicle":{}}`, "")
	if w.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", w.Code)
	}
	cookies := setCookies(w)
	if len(cookies) != 1 {
		t.Fatalf("Set-Cookie count = %d, want 1: %v", len(cookies), w.Header().Values("Set-Cookie"))
	}
	cookie := cookies[0]
	if cookie.Name != "kct_device" {
		t.Errorf("cookie name = %q", cookie.Name)
	}
	if !uuidV4.MatchString(cookie.Value) {
		t.Errorf("cookie value = %q, want a uuid v4", cookie.Value)
	}
	if cookie.Path != "/" {
		t.Errorf("path = %q, want /", cookie.Path)
	}
	if cookie.MaxAge != 60*60*24*365 {
		t.Errorf("max age = %d, want one year", cookie.MaxAge)
	}
	if !cookie.HttpOnly {
		t.Error("cookie must be httpOnly")
	}
	if cookie.SameSite != http.SameSiteLaxMode {
		t.Errorf("same site = %v, want Lax", cookie.SameSite)
	}
	if cookie.Secure {
		t.Error("a development API must not mark the cookie Secure")
	}
}

func TestDeviceFavoritesMarksTheCookieSecureInProduction(t *testing.T) {
	w := postFavorite(favouritesRouter("production"), `{"vehicle":{}}`, "")
	cookies := setCookies(w)
	if len(cookies) != 1 {
		t.Fatalf("Set-Cookie count = %d, want 1", len(cookies))
	}
	if !cookies[0].Secure {
		t.Error("production must mark kct_device Secure")
	}
	if !cookies[0].HttpOnly {
		t.Error("production must keep kct_device httpOnly")
	}
}

func TestDeviceFavoritesReusesAValidCookie(t *testing.T) {
	w := postFavorite(favouritesRouter("development"), `{"vehicle":{}}`, existingDevice)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", w.Code)
	}
	if cookies := setCookies(w); len(cookies) != 0 {
		t.Fatalf("a valid cookie must not be reissued: %v", w.Header().Values("Set-Cookie"))
	}
}

func TestDeviceFavoritesReplacesAMalformedCookie(t *testing.T) {
	for _, bad := range []string{"not-a-uuid", "8F14E45F-CEEA-467F-A1B6-1C0F2B5F9B0A"} {
		w := postFavorite(favouritesRouter("development"), `{"vehicle":{}}`, bad)
		cookies := setCookies(w)
		if len(cookies) != 1 {
			t.Fatalf("%q: Set-Cookie count = %d, want 1", bad, len(cookies))
		}
		if !uuidV4.MatchString(cookies[0].Value) || cookies[0].Value == bad {
			t.Errorf("%q: new cookie = %q", bad, cookies[0].Value)
		}
	}
}

func TestDeviceFavoritesRejectsBadCards(t *testing.T) {
	cases := map[string]string{
		"not json":            `{`,
		"no vehicle":          `{}`,
		"empty vehicle":       `{"vehicle":{}}`,
		"missing id":          `{"vehicle":{"make":"Toyota","model":"RAV4","year":2019,"priceRwf":1,"images":[]}}`,
		"blank model":         `{"vehicle":{"id":"x","make":"Toyota","model":" ","year":2019,"priceRwf":1,"images":[]}}`,
		"year as text":        `{"vehicle":{"id":"x","make":"Toyota","model":"RAV4","year":"2019","priceRwf":1,"images":[]}}`,
		"no price":            `{"vehicle":{"id":"x","make":"Toyota","model":"RAV4","year":2019,"images":[]}}`,
		"images not an array": `{"vehicle":{"id":"x","make":"Toyota","model":"RAV4","year":2019,"priceRwf":1,"images":"none"}}`,
	}
	for name, body := range cases {
		w := postFavorite(favouritesRouter("development"), body, existingDevice)
		if w.Code != http.StatusBadRequest {
			t.Errorf("%s: status = %d, want 400", name, w.Code)
			continue
		}
		var payload struct {
			Success bool `json:"success"`
			Error   struct {
				Code    string `json:"code"`
				Message string `json:"message"`
			} `json:"error"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &payload); err != nil {
			t.Errorf("%s: body is not JSON: %v", name, err)
			continue
		}
		if payload.Success || payload.Error.Code != "invalid_input" || payload.Error.Message == "" {
			t.Errorf("%s: body = %s", name, w.Body.String())
		}
		if got := w.Header().Get("Cache-Control"); got != "no-store" {
			t.Errorf("%s: Cache-Control = %q", name, got)
		}
	}
}

func TestDeviceFavoritesRemoveRequiresVehicleID(t *testing.T) {
	r := favouritesRouter("development")
	req := httptest.NewRequest(http.MethodDelete, "/device-favorites", nil)
	req.AddCookie(&http.Cookie{Name: "kct_device", Value: existingDevice})
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", w.Code)
	}
	if !strings.Contains(w.Body.String(), "vehicleId") {
		t.Fatalf("body should explain vehicleId is required: %s", w.Body.String())
	}
	if cookies := setCookies(w); len(cookies) != 0 {
		t.Fatalf("a valid cookie must not be reissued on DELETE")
	}
}

func TestDeviceFavoritesRemoveRejectsABlankVehicleID(t *testing.T) {
	r := favouritesRouter("development")
	req := httptest.NewRequest(http.MethodDelete, "/device-favorites?vehicleId=%20%20", nil)
	req.AddCookie(&http.Cookie{Name: "kct_device", Value: existingDevice})
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", w.Code)
	}
}
