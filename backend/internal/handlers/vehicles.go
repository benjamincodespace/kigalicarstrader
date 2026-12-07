package handlers

import (
	"errors"
	"fmt"
	"io"
	"net/http"
	"path"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"

	"github.com/kigalicarstrader/backend/internal/b2"
	"github.com/kigalicarstrader/backend/internal/models"
	"github.com/kigalicarstrader/backend/internal/repositories"
	"github.com/kigalicarstrader/backend/internal/services"
	"github.com/kigalicarstrader/backend/internal/utils"
)

func (h *Handler) ListVehicles(c *gin.Context) {
	page, pageSize := pageParams(c)
	f := repositories.VehicleFilter{
		Q:            c.Query("q"),
		Make:         c.Query("make"),
		Model:        c.Query("model"),
		Condition:    c.Query("condition"),
		Fuel:         c.Query("fuel"),
		Transmission: c.Query("transmission"),
		BodyType:     c.Query("bodyType"),
		Location:     c.Query("location"),
		Year:         queryInt(c, "year"),
		MinPrice:     queryInt64(c, "minPrice"),
		MaxPrice:     queryInt64(c, "maxPrice"),
		Sort:         c.Query("sort"),
		Page:         page,
		PageSize:     pageSize,
		SkipCount:    c.Query("count") == "false",
	}
	if c.Query("featured") == "true" {
		f.Featured = true
	}
	if seller := c.Query("sellerId"); seller != "" {
		if id, ok := utils.ObjectID(seller); ok {
			f.SellerID = id
		}
	}
	if user := optionalUser(c); user != primitive.NilObjectID && c.Query("mine") == "true" {
		f.SellerID = user
		f.Status = ""
	}

	items, total, err := h.Svc.ListVehicles(c.Request.Context(), f, optionalUser(c))
	if err != nil {
		utils.Internal(c)
		return
	}
	// Infinite lists ask for count=false: the page size alone tells the client
	// whether another batch exists, so no total is reported.
	if f.SkipCount {
		utils.OK(c, items)
		return
	}
	utils.Paged(c, items, page, pageSize, total)
}

func (h *Handler) GetVehicle(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	viewer := optionalUser(c)
	detail, err := h.Svc.VehicleDetail(c.Request.Context(), id, viewer)
	if err != nil {
		fail(c, err)
		return
	}
	h.Svc.TrackView(id, viewer, c.ClientIP())
	utils.OK(c, detail)
}

func (h *Handler) CreateVehicle(c *gin.Context) {
	var in services.VehicleInput
	if err := c.ShouldBindJSON(&in); err != nil {
		utils.InvalidInput(c, "Please check the vehicle details")
		return
	}
	v, err := h.Svc.CreateVehicle(c.Request.Context(), currentUser(c), in)
	if err != nil {
		fail(c, err)
		return
	}
	utils.Created(c, v)
}

func (h *Handler) UpdateVehicle(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	var in services.VehicleInput
	if err := c.ShouldBindJSON(&in); err != nil {
		utils.InvalidInput(c, "Please check the vehicle details")
		return
	}
	v, err := h.Svc.UpdateVehicle(c.Request.Context(), id, currentUser(c), in)
	if err != nil {
		fail(c, err)
		return
	}
	utils.OK(c, v)
}

func (h *Handler) DeleteVehicle(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	// Administrators moderate every listing, so they may delete any car; anyone
	// else is limited to their own.
	sellerID := currentUser(c)
	if currentRole(c) == models.RoleAdmin {
		sellerID = primitive.NilObjectID
	}
	if err := h.Svc.DeleteVehicle(c.Request.Context(), id, sellerID); err != nil {
		// A listing that is already gone is the end state the caller asked for:
		// a retry after a first attempt whose response was lost, or a card left
		// open after the car was removed elsewhere, must not report a failure and
		// send the person into a retry that can only fail again. A car that
		// exists but belongs to someone else still answers 403 from the service.
		if !errors.Is(err, services.ErrNotFound) {
			fail(c, err)
			return
		}
	}
	utils.NoContent(c)
}

func (h *Handler) MarkVehicleSold(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	var req struct {
		Sold *bool `json:"sold"`
	}
	_ = c.ShouldBindJSON(&req)
	sold := true
	if req.Sold != nil {
		sold = *req.Sold
	}
	v, err := h.Svc.MarkSold(c.Request.Context(), id, currentUser(c), sold)
	if err != nil {
		fail(c, err)
		return
	}
	utils.OK(c, v)
}

func (h *Handler) MyVehicles(c *gin.Context) {
	page, pageSize := pageParams(c)
	items, total, err := h.Svc.MyVehicles(c.Request.Context(), currentUser(c), page, pageSize)
	if err != nil {
		utils.Internal(c)
		return
	}
	utils.Paged(c, items, page, pageSize, total)
}

func (h *Handler) RecordContact(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	var req struct {
		Channel string `json:"channel" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		utils.InvalidInput(c, "Channel is required")
		return
	}
	if err := h.Svc.RecordContact(c.Request.Context(), id, optionalUser(c), req.Channel); err != nil {
		fail(c, err)
		return
	}
	utils.Created(c, gin.H{"recorded": true})
}

// UploadSignature signs one direct browser upload to Backblaze B2. The
// application key stays server-side: the browser only receives a short-lived
// PUT URL, the key's name and its public address.
func (h *Handler) UploadSignature(c *gin.Context) {
	if !h.Cfg.B2Enabled() {
		utils.Fail(c, http.StatusServiceUnavailable, "b2_unconfigured",
			"Image uploads are not configured on this deployment")
		return
	}
	folder := "vehicles"
	switch c.Query("folder") {
	case "", "vehicles", "kigalicarstrader/vehicles":
	case "avatars", "kigalicarstrader/avatars":
		folder = "avatars"
	case "announcements", "kigalicarstrader/announcements":
		folder = "announcements"
	default:
		utils.InvalidInput(c, "Unsupported upload folder")
		return
	}
	contentType, ok := b2.ContentType(c.Query("ext"))
	if !ok {
		utils.InvalidInput(c, "Only JPG, PNG or WebP images are allowed")
		return
	}
	size, err := strconv.ParseInt(c.Query("size"), 10, 64)
	if err != nil || size <= 0 {
		utils.InvalidInput(c, "The file size in bytes is required")
		return
	}
	if size > h.Cfg.MaxUploadBytes {
		utils.Fail(c, http.StatusRequestEntityTooLarge, "file_too_large",
			fmt.Sprintf("Each photo must be smaller than %d MB", h.Cfg.MaxUploadBytes>>20))
		return
	}
	key, err := h.Svc.B2.ObjectKey(folder, currentUser(c).Hex(), c.Query("ext"))
	if err != nil {
		utils.Internal(c)
		return
	}
	upload, err := h.Svc.B2.PresignPut(key, contentType, size, h.Cfg.MaxUploadBytes, 15*time.Minute)
	if err != nil {
		utils.Fail(c, http.StatusServiceUnavailable, "b2_unconfigured", "Image uploads are not available")
		return
	}
	utils.OK(c, gin.H{
		"uploadUrl": upload.URL,
		"method":    upload.Method,
		"headers":   upload.Headers,
		"key":       upload.Key,
		// The bucket's own address when one is configured; otherwise the media
		// route, which is also what older saved photos already point at.
		"publicUrl":      h.mediaURL(key),
		"maxBytes":       h.Cfg.MaxUploadBytes,
		"allowedFormats": []string{"jpg", "jpeg", "png", "webp"},
	})
}

// UploadImage stores one photo with the API's own B2 credentials, for the key
// UploadSignature handed out. The bytes go browser -> API -> bucket, so the
// bucket needs no CORS rule at all: a phone browser that cannot run a terminal
// to configure the bucket can still upload. The object key, the size and the
// declared image type are all re-checked here, and only the owner's own folder
// (`vehicles/<user>` or `avatars/<user>`) is writable.
func (h *Handler) UploadImage(c *gin.Context) {
	if !h.Cfg.B2Enabled() {
		utils.Fail(c, http.StatusServiceUnavailable, "b2_unconfigured",
			"Image uploads are not configured on this deployment")
		return
	}
	key := strings.TrimPrefix(strings.TrimSpace(c.Query("key")), "/")
	owner := currentUser(c).Hex()
	if !strings.HasPrefix(key, "vehicles/"+owner+"/") &&
		!strings.HasPrefix(key, "avatars/"+owner+"/") &&
		!strings.HasPrefix(key, "announcements/"+owner+"/") {
		utils.InvalidInput(c, "Unknown upload slot")
		return
	}
	contentType, ok := b2.ContentType(path.Ext(key))
	if !ok {
		utils.InvalidInput(c, "Only JPG, PNG or WebP images are allowed")
		return
	}
	max := h.Cfg.MaxUploadBytes
	if c.Request.ContentLength > max {
		utils.Fail(c, http.StatusRequestEntityTooLarge, "file_too_large",
			fmt.Sprintf("Each photo must be smaller than %d MB", max>>20))
		return
	}
	data, err := io.ReadAll(io.LimitReader(c.Request.Body, max+1))
	if err != nil {
		utils.InvalidInput(c, "The photo could not be read. Please try again.")
		return
	}
	if int64(len(data)) > max {
		utils.Fail(c, http.StatusRequestEntityTooLarge, "file_too_large",
			fmt.Sprintf("Each photo must be smaller than %d MB", max>>20))
		return
	}
	if len(data) == 0 {
		utils.InvalidInput(c, "The photo is empty")
		return
	}
	// The extension comes from the key, so check the bytes really are that
	// image; otherwise the bucket would serve whatever was posted.
	if got := http.DetectContentType(data); got != contentType {
		utils.InvalidInput(c, "That file is not a JPG, PNG or WebP image")
		return
	}
	if err := h.Svc.B2.Put(c.Request.Context(), key, contentType, data); err != nil {
		utils.Fail(c, http.StatusBadGateway, "storage_unreachable",
			"The image could not be saved to storage. Please try again.")
		return
	}
	utils.Created(c, gin.H{
		"key":       key,
		"publicUrl": h.mediaURL(key),
		"maxBytes":  max,
	})
}

// MediaPath is the address a stored key is served from when no public bucket
// address is configured: the API streams the bytes itself, which is why a
// private bucket needs no public setting and no CORS rule. The path is relative
// so it follows whatever origin the site is loaded from.
func MediaPath(key string) string {
	return "/api/v1/media/" + strings.TrimPrefix(strings.TrimSpace(key), "/")
}

// mediaURL is the address a stored key is served from, and it is always the
// site's own media route. Saving the bucket's address here used to point a
// listing at Backblaze itself, so a phone whose network could not reach, or did
// not trust, that host showed a broken photo while the same listing worked on
// another phone — and nothing on the site could fix the stored link. One
// relative address per photo means one place to look and one place to fix.
//
// Bandwidth is still saved: when the public address has proved it serves the
// bucket, the media route answers with a short redirect to it, so the bytes
// never pass through the API and a wrong address falls back to streaming.
func (h *Handler) mediaURL(key string) string {
	return MediaPath(key)
}

// Media serves one stored photo. With a public bucket configured it only
// redirects, so the bytes come from the bucket or the CDN; on a private bucket
// it streams the object with the API's own credentials, which is why no read
// permission is ever granted to the public. The key must be one the upload
// route can create.
func (h *Handler) Media(c *gin.Context) {
	key := strings.TrimPrefix(strings.TrimSpace(c.Param("key")), "/")
	contentType, ok := b2.ContentType(path.Ext(key))
	if !ok || (!strings.HasPrefix(key, "vehicles/") &&
		!strings.HasPrefix(key, "avatars/") &&
		!strings.HasPrefix(key, "announcements/")) {
		utils.Fail(c, http.StatusNotFound, "not_found", "Image not found")
		return
	}
	// With a verified public bucket the API only points the browser at the
	// object: a redirect is a few bytes of headers, while streaming the file
	// would put every photo back on the API instance's bandwidth and CPU. Old
	// listings saved before this stored /api/v1/media/... links, so keeping the
	// route (as a redirect) also moves every existing photo for free. The
	// redirect is temporary and short-lived on purpose: a public address that
	// stops working must fall back to streaming here, and a cached permanent
	// redirect would keep the broken address in the visitor's browser.
	if h.Svc.B2.PublicEnabled() {
		// Never stored by the browser or a CDN: the decision is made again on
		// every request, so an address that stops working goes back to
		// streaming instead of staying a remembered dead end on a device.
		c.Header("Cache-Control", "no-store")
		c.Redirect(http.StatusFound, h.Svc.B2.PublicURL(key))
		return
	}
	body, size, err := h.Svc.B2.Open(c.Request.Context(), key)
	if err != nil {
		if errors.Is(err, b2.ErrNotFound) {
			utils.Fail(c, http.StatusNotFound, "not_found", "Image not found")
			return
		}
		utils.Fail(c, http.StatusBadGateway, "storage_unreachable", "The image is not available right now")
		return
	}
	defer body.Close()
	c.Header("Content-Type", contentType)
	// Keys are unique per upload, so a photo never changes: cache it for a year.
	c.Header("Cache-Control", "public, max-age=31536000, s-maxage=31536000, immutable")
	if size > 0 {
		c.Header("Content-Length", strconv.FormatInt(size, 10))
	}
	c.Status(http.StatusOK)
	if _, err := io.Copy(c.Writer, body); err != nil {
		// The visitor hung up mid-download; nothing left to report.
		return
	}
}

func (h *Handler) DeleteUpload(c *gin.Context) {
	var req struct {
		PublicID string `json:"publicId" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		utils.InvalidInput(c, "publicId is required")
		return
	}
	// Only the owner of the asset may delete it; without this any signed-in
	// account could destroy another seller's photos or avatar by public id.
	owned, err := h.Svc.Store.OwnsUpload(c.Request.Context(), currentUser(c), req.PublicID)
	if err != nil {
		utils.Internal(c)
		return
	}
	if !owned {
		utils.Forbidden(c)
		return
	}
	if err := h.Svc.DeleteUpload(c.Request.Context(), req.PublicID); err != nil {
		utils.Internal(c)
		return
	}
	utils.NoContent(c)
}

func queryInt(c *gin.Context, key string) int {
	n, _ := strconv.Atoi(c.Query(key))
	return n
}

func queryInt64(c *gin.Context, key string) int64 {
	n, _ := strconv.ParseInt(c.Query(key), 10, 64)
	return n
}

var _ = mongo.ErrNoDocuments
