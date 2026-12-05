package config

import (
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/joho/godotenv"
)

// Config holds every runtime setting. Values come from the environment only;
// secrets are never committed.
type Config struct {
	Env  string
	Port string

	MongoURI      string
	MongoDatabase string
	// MongoMaxPool caps concurrent database connections.
	MongoMaxPool uint64

	// RequestTimeout bounds one API request, including its database work.
	RequestTimeout time.Duration
	// RateLimitPerMin is the per-IP request budget for the whole API.
	RateLimitPerMin int

	JWTSecret   string
	JWTTTL      time.Duration
	WSTicketTTL time.Duration

	// AdminSuperKey gates administrator registration. It exists only in the API
	// environment; when it is empty, /auth/register is disabled.
	AdminSuperKey string

	// AllowResetToken returns the password-reset token in the API response so the
	// flow can be exercised without an email provider. It is honoured for local
	// development only: production never returns the token, whatever it says.
	AllowResetToken bool

	// Cloudinary keeps serving the photos uploaded before the B2 move; it is
	// only needed for deleting those legacy assets.
	CloudinaryCloudName string
	CloudinaryAPIKey    string
	CloudinaryAPISecret string

	// Backblaze B2 stores new listing photos and avatars through the
	// S3-compatible API. The application key never leaves the API; browsers get
	// one short-lived signed PUT URL per file.
	B2KeyID     string
	B2AppKey    string
	B2Bucket    string
	B2Region    string
	B2PublicURL string

	// Gemini reads a pasted car advert into the Add-a-car fields. The key never
	// leaves the API; an empty key disables the helper.
	GeminiAPIKey string
	GeminiModel  string

	// Vercel monitoring reads the live project through the Vercel REST API. The
	// token stays in the API process; an empty token disables the monitor.
	VercelToken     string
	VercelProjectID string
	VercelTeamID    string

	FrontendURLs []string

	// TrustedProxies lists the reverse proxies (the Next.js server) whose
	// X-Forwarded-For header may be believed when resolving the client IP.
	TrustedProxies []string

	MaxUploadBytes int64
}

// Load reads .env (when present) then the process environment.
func Load() (*Config, error) {
	_ = godotenv.Load()

	cfg := &Config{
		Env:                 env("APP_ENV", "development"),
		Port:                env("PORT", "8080"),
		MongoURI:            strings.TrimSpace(os.Getenv("MONGODB_URI")),
		MongoDatabase:       env("MONGODB_DATABASE", "kigalicarstrader"),
		MongoMaxPool:        uint64(envInt("MONGO_MAX_POOL_SIZE", 200)),
		RequestTimeout:      envDuration("REQUEST_TIMEOUT_SECONDS", 20*time.Second),
		RateLimitPerMin:     envInt("RATE_LIMIT_PER_MINUTE", 600),
		JWTSecret:           strings.TrimSpace(os.Getenv("JWT_SECRET")),
		JWTTTL:              envHours("JWT_TTL_HOURS", 24*7*time.Hour),
		WSTicketTTL:         envDuration("WS_TICKET_TTL_SECONDS", 60*time.Second),
		AdminSuperKey:       strings.TrimSpace(os.Getenv("ADMIN_SUPER_KEY")),
		AllowResetToken:     envBool("ALLOW_RESET_TOKEN_IN_RESPONSE", false),
		CloudinaryCloudName: strings.TrimSpace(os.Getenv("CLOUDINARY_CLOUD_NAME")),
		CloudinaryAPIKey:    strings.TrimSpace(os.Getenv("CLOUDINARY_API_KEY")),
		CloudinaryAPISecret: strings.TrimSpace(os.Getenv("CLOUDINARY_API_SECRET")),
		B2KeyID:             strings.TrimSpace(os.Getenv("B2_KEY_ID")),
		B2AppKey:            strings.TrimSpace(os.Getenv("B2_APPLICATION_KEY")),
		B2Bucket:            strings.TrimSpace(os.Getenv("B2_BUCKET")),
		B2Region:            strings.TrimSpace(os.Getenv("B2_REGION")),
		B2PublicURL:         strings.TrimSpace(os.Getenv("B2_PUBLIC_URL")),
		GeminiAPIKey:        strings.TrimSpace(os.Getenv("GEMINI_API_KEY")),
		GeminiModel:         env("GEMINI_MODEL", "gemini-3.5-flash-lite"),
		VercelToken:         strings.TrimSpace(os.Getenv("VERCEL_API_TOKEN")),
		VercelProjectID:     strings.TrimSpace(os.Getenv("VERCEL_PROJECT_ID")),
		VercelTeamID:        strings.TrimSpace(os.Getenv("VERCEL_TEAM_ID")),
		FrontendURLs:        splitList(env("FRONTEND_URL", "http://localhost:3000")),
		TrustedProxies:      splitList(env("TRUSTED_PROXIES", "127.0.0.1,::1")),
		MaxUploadBytes:      5 << 20, // 5 MiB per image, enforced by the signature policy
	}

	var missing []string
	if cfg.MongoURI == "" {
		missing = append(missing, "MONGODB_URI")
	}
	if len(cfg.JWTSecret) < 32 {
		missing = append(missing, "JWT_SECRET (at least 32 characters)")
	}
	if len(missing) > 0 {
		return nil, fmt.Errorf("missing or invalid configuration: %s", strings.Join(missing, ", "))
	}
	return cfg, nil
}

// VercelEnabled reports whether the monitoring page can reach Vercel.
func (c *Config) VercelEnabled() bool {
	return c.VercelToken != "" && c.VercelProjectID != ""
}

// LegacyCloudinaryEnabled reports whether the pre-B2 assets can still be deleted.
func (c *Config) LegacyCloudinaryEnabled() bool {
	return c.CloudinaryCloudName != "" && c.CloudinaryAPIKey != "" && c.CloudinaryAPISecret != ""
}

// B2Enabled reports whether new image uploads can be signed.
func (c *Config) B2Enabled() bool {
	return c.B2KeyID != "" && c.B2AppKey != "" && c.B2Bucket != "" && c.B2Region != ""
}

// IsProduction reports whether strict cookie/security settings apply.
func (c *Config) IsProduction() bool {
	return strings.EqualFold(c.Env, "production")
}

// envBool reads a switch: true/1/yes/on turn it on, false/0/no/off turn it off,
// and anything else keeps the fallback.
func envBool(key string, fallback bool) bool {
	switch strings.ToLower(strings.TrimSpace(os.Getenv(key))) {
	case "1", "true", "yes", "on":
		return true
	case "0", "false", "no", "off":
		return false
	}
	return fallback
}

func env(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

// envInt reads a positive whole number, falling back on anything else.
func envInt(key string, fallback int) int {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return fallback
	}
	n, err := strconv.Atoi(v)
	if err != nil || n <= 0 {
		return fallback
	}
	return n
}

// envDuration reads a value expressed in seconds. A bare number is seconds
// (WS_TICKET_TTL_SECONDS=60), and an explicit duration ("90s") also works.
func envDuration(key string, fallback time.Duration) time.Duration {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return fallback
	}
	if n, err := strconv.Atoi(v); err == nil {
		if n <= 0 {
			return fallback
		}
		return time.Duration(n) * time.Second
	}
	if d, err := time.ParseDuration(v); err == nil && d > 0 {
		return d
	}
	return fallback
}

// envHours reads a value expressed in hours. The documented form is a bare
// number of hours (JWT_TTL_HOURS=168 is one week), so a bare number must never
// be read as seconds; an explicit duration such as "48h" is honoured too.
func envHours(key string, fallback time.Duration) time.Duration {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return fallback
	}
	if n, err := strconv.Atoi(v); err == nil {
		if n <= 0 {
			return fallback
		}
		return time.Duration(n) * time.Hour
	}
	if d, err := time.ParseDuration(v); err == nil && d > 0 {
		return d
	}
	return fallback
}

func splitList(v string) []string {
	parts := strings.Split(v, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	if len(out) == 0 {
		return []string{"http://localhost:3000"}
	}
	return out
}

// ErrNotConfigured is returned by optional integrations that lack credentials.
var ErrNotConfigured = errors.New("integration is not configured")
