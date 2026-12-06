package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/kigalicarstrader/backend/internal/b2"
	"github.com/kigalicarstrader/backend/internal/cloudinary"
	"github.com/kigalicarstrader/backend/internal/config"
	"github.com/kigalicarstrader/backend/internal/database"
	"github.com/kigalicarstrader/backend/internal/handlers"
	"github.com/kigalicarstrader/backend/internal/middleware"
	"github.com/kigalicarstrader/backend/internal/repositories"
	"github.com/kigalicarstrader/backend/internal/routes"
	"github.com/kigalicarstrader/backend/internal/services"
	"github.com/kigalicarstrader/backend/internal/websocket"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("configuration: %v", err)
	}
	if cfg.IsProduction() {
		gin.SetMode(gin.ReleaseMode)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	db, disconnect, err := database.Connect(ctx, cfg.MongoURI, cfg.MongoDatabase, cfg.MongoMaxPool)
	if err != nil {
		log.Fatalf("mongodb: %v", err)
	}
	defer func() {
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = disconnect(shutdownCtx)
	}()

	if err := database.EnsureIndexes(ctx, db); err != nil {
		log.Fatalf("mongodb indexes: %v", err)
	}

	cloud := cloudinary.New(cfg.CloudinaryCloudName, cfg.CloudinaryAPIKey, cfg.CloudinaryAPISecret)
	if !cloud.Enabled() {
		log.Println("cloudinary: credentials missing — legacy photos can no longer be deleted")
	}
	storage := b2.New(cfg.B2KeyID, cfg.B2AppKey, cfg.B2Bucket, cfg.B2Region, cfg.B2PublicURL)
	if !storage.Enabled() {
		log.Println("b2: storage credentials missing — image uploads will be unavailable")
	}
	// A published address that does not actually serve the bucket would turn
	// every photo into a broken image, so it is proven with one probe write and
	// read. Until then (and if it fails) photos stay on the API's media route.
	if storage.ConfiguredPublic() {
		go func() {
			ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
			defer cancel()
			storage.VerifyPublic(ctx)
		}()
	}

	// One photo may be 5 MiB over a mobile connection, so the upload route is
	// allowed far longer than a JSON request.
	const uploadTimeout = 2 * time.Minute

	hub := websocket.NewHub()
	store := repositories.New(db)
	svc := services.New(store, cfg, cloud, storage)
	defer svc.Stop()
	svc.Notifier = hub
	h := handlers.New(svc, hub, cfg)

	router := gin.New()
	router.Use(gin.Logger(), gin.Recovery())
	router.Use(middleware.Security())
	router.Use(middleware.CORS(cfg.FrontendURLs))
	// Every request gets a deadline so a slow database frees its connection
	// quickly instead of letting a traffic burst exhaust the pool. Relayed photo
	// uploads get longer: a phone on a slow network sends several megabytes.
	router.Use(middleware.Timeout(cfg.RequestTimeout, map[string]time.Duration{
		"/api/v1/uploads": uploadTimeout,
	}))
	router.Use(middleware.RateLimit(cfg.RateLimitPerMin, time.Minute))
	// The Next.js server proxies every /api request, so without trusted
	// proxies every user would share one rate-limit bucket (and one view IP).
	if err := router.SetTrustedProxies(cfg.TrustedProxies); err != nil {
		log.Fatalf("trusted proxies: %v", err)
	}

	routes.Register(router, h, cfg)

	// Background maintenance: warn sellers before their listing expires.
	go func() {
		ticker := time.NewTicker(6 * time.Hour)
		defer ticker.Stop()
		for {
			if err := svc.NotifyExpiringVehicles(context.Background()); err != nil {
				log.Printf("expiry notifications: %v", err)
			}
			// Listings that have been off the market for a month are removed with
			// their photos, so dead cars stop costing storage.
			if removed, err := svc.CleanExpiredListings(context.Background()); err != nil {
				log.Printf("expired listing cleanup: %v", err)
			} else if removed > 0 {
				log.Printf("cleanup: removed %d listings that expired over %s ago", removed, services.ExpiredListingGrace)
			}
			<-ticker.C
		}
	}()

	server := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           router,
		ReadHeaderTimeout: 10 * time.Second,
		// Reading the body may be the slow part now that photo bytes are relayed
		// through the API; the header timeout above still guards the handshake.
		ReadTimeout: 2 * time.Minute,
		// WriteTimeout sits just above the longest request deadline, so a stuck
		// handler is cut off instead of holding the connection open.
		WriteTimeout:   uploadTimeout + 30*time.Second,
		IdleTimeout:    120 * time.Second,
		MaxHeaderBytes: 1 << 20,
	}

	go func() {
		log.Printf("API listening on :%s (env=%s)", cfg.Port, cfg.Env)
		if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("http server: %v", err)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)
	<-stop

	log.Println("shutting down API")
	shutdownCtx, shutdownCancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer shutdownCancel()
	if err := server.Shutdown(shutdownCtx); err != nil {
		log.Printf("shutdown: %v", err)
	}
}
