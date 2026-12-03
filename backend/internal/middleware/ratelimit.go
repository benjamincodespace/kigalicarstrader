package middleware

import (
	"net/http"
	"strconv"
	"sync"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/kigalicarstrader/backend/internal/utils"
)

type bucket struct {
	count   int
	resetAt time.Time
}

// RateLimit applies a fixed-window per-IP limit. It is intentionally in-process:
// put a shared limiter (Redis) in front when running more than one instance.
func RateLimit(limit int, window time.Duration) gin.HandlerFunc {
	return RateLimitWith(limit, window, "rate_limited", "Too many requests. Please slow down.")
}

// RateLimitWith is RateLimit with wording for the endpoint's caller, so a rate
// limit can explain itself (for example on the AI helper).
func RateLimitWith(limit int, window time.Duration, code, message string) gin.HandlerFunc {
	var mu sync.Mutex
	buckets := make(map[string]*bucket)
	lastSweep := time.Now()

	return func(c *gin.Context) {
		now := time.Now()
		key := c.ClientIP()

		mu.Lock()
		if now.Sub(lastSweep) > 10*time.Minute {
			for k, b := range buckets {
				if now.After(b.resetAt) {
					delete(buckets, k)
				}
			}
			lastSweep = now
		}
		b, ok := buckets[key]
		if !ok || now.After(b.resetAt) {
			b = &bucket{count: 0, resetAt: now.Add(window)}
			buckets[key] = b
		}
		b.count++
		exceeded := b.count > limit
		retry := int(time.Until(b.resetAt).Seconds())
		mu.Unlock()

		c.Header("X-RateLimit-Limit", strconv.Itoa(limit))
		if exceeded {
			c.Header("Retry-After", strconv.Itoa(max(retry, 1)))
			utils.Fail(c, http.StatusTooManyRequests, code, message)
			return
		}
		c.Next()
	}
}
