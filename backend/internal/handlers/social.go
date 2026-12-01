package handlers

import (
	"strconv"

	"github.com/gin-gonic/gin"

	"github.com/kigalicarstrader/backend/internal/utils"
)

// ---- Favorites ----

func (h *Handler) ListFavorites(c *gin.Context) {
	page, pageSize := pageParams(c)
	items, total, err := h.Svc.ListFavorites(c.Request.Context(), currentUser(c), page, pageSize)
	if err != nil {
		utils.Internal(c)
		return
	}
	utils.Paged(c, items, page, pageSize, total)
}

func (h *Handler) AddFavorite(c *gin.Context) {
	id, ok := pathID(c, "vehicleId")
	if !ok {
		return
	}
	if err := h.Svc.AddFavorite(c.Request.Context(), currentUser(c), id); err != nil {
		fail(c, err)
		return
	}
	utils.Created(c, gin.H{"favorite": true})
}

func (h *Handler) RemoveFavorite(c *gin.Context) {
	id, ok := pathID(c, "vehicleId")
	if !ok {
		return
	}
	if err := h.Svc.RemoveFavorite(c.Request.Context(), currentUser(c), id); err != nil {
		fail(c, err)
		return
	}
	utils.OK(c, gin.H{"favorite": false})
}

// ---- Not interested ----

func (h *Handler) ListDislikes(c *gin.Context) {
	page, pageSize := pageParams(c)
	items, total, err := h.Svc.ListDislikes(c.Request.Context(), currentUser(c), page, pageSize)
	if err != nil {
		utils.Internal(c)
		return
	}
	utils.Paged(c, items, page, pageSize, total)
}

func (h *Handler) AddDislike(c *gin.Context) {
	id, ok := pathID(c, "vehicleId")
	if !ok {
		return
	}
	var req struct {
		Reason string `json:"reason"`
	}
	// A missing body just means no reason was written; the service trims and
	// caps it.
	_ = c.ShouldBindJSON(&req)
	if err := h.Svc.AddDislike(c.Request.Context(), currentUser(c), id, req.Reason); err != nil {
		fail(c, err)
		return
	}
	utils.Created(c, gin.H{"disliked": true})
}

func (h *Handler) RemoveDislike(c *gin.Context) {
	id, ok := pathID(c, "vehicleId")
	if !ok {
		return
	}
	if err := h.Svc.RemoveDislike(c.Request.Context(), currentUser(c), id); err != nil {
		fail(c, err)
		return
	}
	utils.OK(c, gin.H{"disliked": false})
}

// ---- Comments ----

func (h *Handler) ListComments(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	page, pageSize := pageParams(c)
	if pageSize > 20 {
		pageSize = 20
	}
	items, totalTop, totalAll, err := h.Svc.ListComments(c.Request.Context(), id, page, pageSize)
	if err != nil {
		fail(c, err)
		return
	}
	utils.Paged(c, gin.H{"items": items, "count": totalAll}, page, pageSize, totalTop)
}

func (h *Handler) AddComment(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	var req struct {
		Body string `json:"body" binding:"required,max=1000"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		utils.InvalidInput(c, "Write a comment first")
		return
	}
	comment, err := h.Svc.AddComment(c.Request.Context(), id, currentUser(c), req.Body, nil)
	if err != nil {
		fail(c, err)
		return
	}
	utils.Created(c, comment)
}

func (h *Handler) AddReply(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	var req struct {
		Body string `json:"body" binding:"required,max=1000"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		utils.InvalidInput(c, "Write a reply first")
		return
	}
	parent, err := h.Svc.CommentVehicle(c.Request.Context(), id)
	if err != nil {
		fail(c, err)
		return
	}
	comment, err := h.Svc.AddComment(c.Request.Context(), parent, currentUser(c), req.Body, &id)
	if err != nil {
		fail(c, err)
		return
	}
	utils.Created(c, comment)
}

func (h *Handler) UpdateComment(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	var req struct {
		Body string `json:"body" binding:"required,max=1000"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		utils.InvalidInput(c, "Write a comment first")
		return
	}
	comment, err := h.Svc.UpdateComment(c.Request.Context(), id, currentUser(c), req.Body)
	if err != nil {
		fail(c, err)
		return
	}
	utils.OK(c, comment)
}

func (h *Handler) DeleteComment(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	removed, err := h.Svc.DeleteComment(c.Request.Context(), id, currentUser(c), currentRole(c) == "admin")
	if err != nil {
		fail(c, err)
		return
	}
	utils.OK(c, gin.H{"deleted": removed})
}

func (h *Handler) ReportComment(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	var req struct {
		Reason string `json:"reason" binding:"max=500"`
	}
	_ = c.ShouldBindJSON(&req)
	created, err := h.Svc.ReportComment(c.Request.Context(), id, currentUser(c), req.Reason)
	if err != nil {
		fail(c, err)
		return
	}
	utils.Created(c, gin.H{"reported": true, "created": created})
}

func (h *Handler) ReportVehicle(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	var req struct {
		Reason string `json:"reason" binding:"required,max=500"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		utils.InvalidInput(c, "Choose a reason for the report")
		return
	}
	created, err := h.Svc.ReportVehicle(c.Request.Context(), id, currentUser(c), req.Reason)
	if err != nil {
		fail(c, err)
		return
	}
	utils.Created(c, gin.H{"reported": true, "created": created})
}

// ---- Reviews ----

func (h *Handler) ListReviews(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	page, pageSize := pageParams(c)
	items, total, summary, err := h.Svc.ListReviews(c.Request.Context(), id, page, pageSize)
	if err != nil {
		fail(c, err)
		return
	}
	utils.Paged(c, gin.H{"items": items, "summary": summary}, page, pageSize, total)
}

func (h *Handler) ReviewSummary(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	_, _, summary, err := h.Svc.ListReviews(c.Request.Context(), id, 1, 1)
	if err != nil {
		fail(c, err)
		return
	}
	utils.OK(c, summary)
}

func (h *Handler) AddReview(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	var req struct {
		Rating int    `json:"rating" binding:"required,min=1,max=5"`
		Body   string `json:"body" binding:"max=1000"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		utils.InvalidInput(c, "Choose a rating between 1 and 5")
		return
	}
	if err := h.Svc.AddReview(c.Request.Context(), id, currentUser(c), req.Rating, req.Body); err != nil {
		fail(c, err)
		return
	}
	utils.Created(c, gin.H{"message": "Review submitted"})
}

// ---- Notifications ----

func (h *Handler) ListNotifications(c *gin.Context) {
	page, pageSize := pageParams(c)
	unreadOnly := c.Query("unread") == "true"
	items, total, err := h.Svc.Notifications(c.Request.Context(), currentUser(c), page, pageSize, unreadOnly)
	if err != nil {
		utils.Internal(c)
		return
	}
	messages, notifications, _ := h.Svc.UnreadCounts(c.Request.Context(), currentUser(c))
	utils.Paged(c, gin.H{"items": items, "unreadMessages": messages, "unreadNotifications": notifications}, page, pageSize, total)
}

func (h *Handler) MarkNotificationRead(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	if err := h.Svc.MarkNotificationRead(c.Request.Context(), id, currentUser(c)); err != nil {
		utils.Internal(c)
		return
	}
	utils.OK(c, gin.H{"read": true})
}

func (h *Handler) MarkAllNotificationsRead(c *gin.Context) {
	n, err := h.Svc.MarkAllNotificationsRead(c.Request.Context(), currentUser(c))
	if err != nil {
		utils.Internal(c)
		return
	}
	utils.OK(c, gin.H{"updated": n})
}

// ---- Analytics ----

func (h *Handler) AnalyticsOverview(c *gin.Context) {
	days, _ := strconv.Atoi(c.DefaultQuery("days", "30"))
	stats, trend, top, err := h.Svc.AnalyticsOverview(c.Request.Context(), currentUser(c), days)
	if err != nil {
		utils.Internal(c)
		return
	}
	utils.OK(c, gin.H{"stats": stats, "trend": trend, "topVehicle": top})
}

func (h *Handler) VehicleAnalytics(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	days, _ := strconv.Atoi(c.DefaultQuery("days", "30"))
	stats, trend, err := h.Svc.VehicleAnalytics(c.Request.Context(), id, days)
	if err != nil {
		utils.Internal(c)
		return
	}
	utils.OK(c, gin.H{"stats": stats, "trend": trend})
}

// ---- Admin ----

func (h *Handler) AdminDashboard(c *gin.Context) {
	d, err := h.Svc.AdminDashboard(c.Request.Context())
	if err != nil {
		utils.Internal(c)
		return
	}
	utils.OK(c, d)
}

func (h *Handler) AdminUsers(c *gin.Context) {
	page, pageSize := pageParams(c)
	users, total, err := h.Svc.AdminUsers(c.Request.Context(), page, pageSize, c.Query("q"))
	if err != nil {
		utils.Internal(c)
		return
	}
	out := make([]interface{}, 0, len(users))
	for i := range users {
		out = append(out, users[i].ToPublic(true))
	}
	utils.Paged(c, out, page, pageSize, total)
}

func (h *Handler) AdminVehicles(c *gin.Context) {
	page, pageSize := pageParams(c)
	items, total, err := h.Svc.AdminVehicles(c.Request.Context(), page, pageSize, c.Query("status"), c.Query("q"))
	if err != nil {
		utils.Internal(c)
		return
	}
	utils.Paged(c, items, page, pageSize, total)
}

func (h *Handler) AdminReports(c *gin.Context) {
	page, pageSize := pageParams(c)
	items, total, err := h.Svc.ListingReports(c.Request.Context(), c.Query("status"), page, pageSize)
	if err != nil {
		utils.Internal(c)
		return
	}
	utils.Paged(c, items, page, pageSize, total)
}

func (h *Handler) AdminResolveReport(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	var req struct {
		Status string `json:"status" binding:"required,oneof=resolved dismissed"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		utils.InvalidInput(c, "Status must be resolved or dismissed")
		return
	}
	if err := h.Svc.ResolveReport(c.Request.Context(), currentUser(c), id, req.Status); err != nil {
		fail(c, err)
		return
	}
	utils.OK(c, gin.H{"status": req.Status})
}

func (h *Handler) AdminSetVehicleStatus(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	var req struct {
		Status string `json:"status" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		utils.InvalidInput(c, "Status is required")
		return
	}
	v, err := h.Svc.AdminSetVehicleStatus(c.Request.Context(), currentUser(c), id, req.Status)
	if err != nil {
		fail(c, err)
		return
	}
	utils.OK(c, v)
}
