package routes

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/kigalicarstrader/backend/internal/config"
	"github.com/kigalicarstrader/backend/internal/handlers"
	"github.com/kigalicarstrader/backend/internal/middleware"
	"github.com/kigalicarstrader/backend/internal/utils"
)

// Register mounts the API. REST handles CRUD; the WebSocket pushes
// notifications to signed-in clients.
func Register(r *gin.Engine, h *handlers.Handler, cfg *config.Config) {
	auth := middleware.Auth(cfg.JWTSecret)
	optional := middleware.OptionalAuth(cfg.JWTSecret)
	adminOnly := middleware.RequireRole("admin")

	api := r.Group("/api/v1")

	api.GET("/health", func(c *gin.Context) {
		utils.OK(c, gin.H{"status": "ok", "time": time.Now().UTC()})
	})

	// Auth
	authGroup := api.Group("/auth")
	authGroup.Use(middleware.RateLimit(20, time.Minute))
	authGroup.POST("/signup", h.Signup)
	// Administrator registration, gated by ADMIN_SUPER_KEY in the API env.
	authGroup.POST("/register", h.Register)
	authGroup.POST("/login", h.Login)
	authGroup.POST("/logout", h.Logout)
	authGroup.POST("/forgot-password", h.ForgotPassword)
	authGroup.POST("/reset-password", h.ResetPassword)

	// Current user + realtime ticket
	me := api.Group("")
	me.Use(auth)
	me.GET("/users/me", h.Me)
	me.PATCH("/users/me", h.UpdateMe)
	me.GET("/users/me/vehicles", h.MyVehicles)
	me.GET("/auth/ws-ticket", h.WSTicket)
	me.GET("/unread", h.UnreadCounts)

	// Contact numbers and social profiles the administrator maintains.
	api.GET("/site/settings", h.SiteSettings)

	// Video links the admin saved, played on their own platform.
	api.GET("/videos", h.Videos)

	// Every call and WhatsApp tap anywhere on the site, for the admin tracker.
	api.POST("/contact-events", optional, middleware.RateLimit(60, time.Minute), h.RecordSiteContact)

	api.GET("/users/:id", optional, h.PublicUser)
	api.GET("/users/:id/reviews", h.ListReviews)
	api.GET("/users/:id/reviews/summary", h.ReviewSummary)
	me.POST("/users/:id/reviews", h.AddReview)

	// Vehicles
	api.GET("/vehicles", optional, h.ListVehicles)
	api.GET("/vehicles/:id", optional, h.GetVehicle)
	api.GET("/vehicles/:id/comments", h.ListComments)
	api.POST("/vehicles/:id/contact", optional, h.RecordContact)
	// Only the admin team publishes listings.
	me.POST("/vehicles", adminOnly, h.CreateVehicle)
	me.PATCH("/vehicles/:id", h.UpdateVehicle)
	me.DELETE("/vehicles/:id", h.DeleteVehicle)
	me.PATCH("/vehicles/:id/sold", h.MarkVehicleSold)
	me.POST("/vehicles/:id/report", middleware.RateLimit(10, time.Minute), h.ReportVehicle)
	me.GET("/analytics/vehicles/:id", h.VehicleAnalytics)

	// Comments (auth required to write, public to read). Writing is rate limited
	// per IP in addition to the per-user validation in the service layer.
	writeComment := middleware.RateLimit(20, time.Minute)
	me.POST("/vehicles/:id/comments", writeComment, h.AddComment)
	me.PUT("/comments/:id", writeComment, h.UpdateComment)
	me.DELETE("/comments/:id", h.DeleteComment)
	me.POST("/comments/:id/replies", writeComment, h.AddReply)
	me.POST("/comments/:id/report", middleware.RateLimit(10, time.Minute), h.ReportComment)

	// Guest favourites: no account needed, grouped by the kct_device cookie.
	api.GET("/device-favorites", middleware.RateLimit(240, time.Minute), h.ListDeviceFavorites)
	api.POST("/device-favorites", middleware.RateLimit(120, time.Minute), h.CreateDeviceFavorite)
	api.DELETE("/device-favorites", middleware.RateLimit(120, time.Minute), h.RemoveDeviceFavorite)

	// Favorites
	me.GET("/favorites", h.ListFavorites)
	me.POST("/favorites/:vehicleId", h.AddFavorite)
	me.DELETE("/favorites/:vehicleId", h.RemoveFavorite)

	// Not interested: hides a car from the buyer and keeps the reason they gave.
	me.GET("/dislikes", h.ListDislikes)
	me.POST("/dislikes/:vehicleId", h.AddDislike)
	me.DELETE("/dislikes/:vehicleId", h.RemoveDislike)

	// Notifications
	me.GET("/notifications", h.ListNotifications)
	me.GET("/notifications/unread-count", h.UnreadCounts)
	me.PATCH("/notifications/read-all", h.MarkAllNotificationsRead)
	me.PATCH("/notifications/:id/read", h.MarkNotificationRead)
	me.DELETE("/notifications/:id", h.DeleteNotification)
	me.GET("/users/me/notification-preferences", h.GetNotificationPreferences)
	me.PUT("/users/me/notification-preferences", h.UpdateNotificationPreferences)

	// Saved searches drive matched-listing alerts
	me.GET("/users/me/saved-searches", h.SavedSearches)
	me.POST("/users/me/saved-searches", h.CreateSavedSearch)
	me.DELETE("/users/me/saved-searches/:id", h.DeleteSavedSearch)

	// Analytics
	me.GET("/analytics/overview", h.AnalyticsOverview)

	// Photos are served by the API, so the bucket itself can stay private.
	api.GET("/media/*key", h.Media)

	// Uploads: the signature names the object key, then the bytes are posted
	// back here and written to B2 by the API (no bucket CORS rule needed).
	me.POST("/uploads/signature", h.UploadSignature)
	me.POST("/uploads", h.UploadImage)
	me.DELETE("/uploads", h.DeleteUpload)

	// WebSocket: authenticated by the short-lived ticket in the query string.
	api.GET("/ws", h.Connect)

	// Admin
	admin := api.Group("/admin")
	admin.Use(auth, adminOnly)
	admin.GET("/dashboard", h.AdminDashboard)
	admin.GET("/users", h.AdminUsers)
	admin.GET("/vehicles", h.AdminVehicles)
	admin.PATCH("/vehicles/:id/status", h.AdminSetVehicleStatus)
	admin.GET("/reports", h.AdminReports)
	admin.PATCH("/reports/:id", h.AdminResolveReport)
	admin.PATCH("/users/:id/verify", h.AdminSetUserVerified)
	admin.POST("/users", h.AdminCreateUser)
	admin.PUT("/site-settings", h.UpdateSiteSettings)
	admin.GET("/contact-events", h.ContactEvents)
	// Storage diagnosis: variables, DNS and a real test write to B2.
	admin.GET("/storage/b2", h.B2StorageCheck)

	// Video links (YouTube, TikTok, Instagram…). Only the URL is stored.
	admin.GET("/videos", h.Videos)
	admin.POST("/videos", h.CreateVideo)
	admin.DELETE("/videos/:id", h.DeleteVideo)

	// Vercel monitoring: live data from the Vercel REST API, never stored.
	admin.GET("/vercel/overview", h.VercelOverview)
	admin.GET("/vercel/deployments", h.VercelDeployments)
	admin.GET("/vercel/deployments/:id", h.VercelDeployment)
	admin.GET("/vercel/deployments/:id/logs", h.VercelBuildLogs)
	admin.GET("/vercel/runtime-logs", h.VercelRuntimeLogs)
	admin.GET("/vercel/analytics", h.VercelAnalytics)
	admin.GET("/vercel/observability", h.VercelObservability)
	// Reads a pasted advert into the Add-a-car fields with Gemini. Five calls a
	// minute is enough for real use and keeps the free quota safe.
	admin.POST(
		"/ai/listing",
		middleware.RateLimitWith(5, time.Minute, "ai_rate_limited", "Too many AI requests. Wait a minute and try again, or fill the form by hand."),
		h.ParseListingDraft,
	)

	r.NoRoute(func(c *gin.Context) {
		utils.Fail(c, http.StatusNotFound, "not_found", "Endpoint not found")
	})
	r.NoMethod(func(c *gin.Context) {
		utils.Fail(c, http.StatusMethodNotAllowed, "method_not_allowed", "Method not allowed")
	})
}
