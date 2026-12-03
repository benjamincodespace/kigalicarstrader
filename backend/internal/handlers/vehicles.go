package handlers

import (
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"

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
		fail(c, err)
		return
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

// UploadSignature returns a signed Cloudinary payload. Secrets stay server-side.
func (h *Handler) UploadSignature(c *gin.Context) {
	if !h.Cfg.CloudinaryEnabled() {
		utils.Fail(c, http.StatusServiceUnavailable, "cloudinary_unconfigured",
			"Image uploads are not configured on this deployment")
		return
	}
	folder := c.Query("folder")
	if folder == "" {
		folder = "kigalicarstrader/vehicles"
	}
	if folder != "kigalicarstrader/vehicles" && folder != "kigalicarstrader/avatars" {
		utils.InvalidInput(c, "Unsupported upload folder")
		return
	}
	params, err := h.Svc.Cloud.SignUpload(folder, h.Cfg.MaxUploadBytes)
	if err != nil {
		utils.Fail(c, http.StatusServiceUnavailable, "cloudinary_unconfigured", "Image uploads are not available")
		return
	}
	utils.OK(c, params)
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
	if err := h.Svc.Cloud.Delete(c.Request.Context(), req.PublicID); err != nil {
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
