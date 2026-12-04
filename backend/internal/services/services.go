package services

import (
	"errors"

	"github.com/kigalicarstrader/backend/internal/cloudinary"
	"github.com/kigalicarstrader/backend/internal/config"
	"github.com/kigalicarstrader/backend/internal/repositories"
)

// Domain errors mapped to HTTP status codes by the handlers.
var (
	ErrNotFound  = errors.New("not found")
	ErrForbidden = errors.New("forbidden")
	ErrConflict  = errors.New("conflict")
	ErrInvalid   = errors.New("invalid input")
	// ErrDisabled marks a feature that the current environment has not enabled.
	ErrDisabled = errors.New("disabled")
	// ErrTimeout means the upstream AI took too long to answer.
	ErrTimeout = errors.New("ai timeout")
	// ErrSuperKey is returned when administrator registration uses a bad key.
	ErrSuperKey = errors.New("invalid super key")
	// ErrNotAdvert means the pasted text is not a car advert, so the AI helper
	// refuses before spending a Gemini request on it.
	ErrNotAdvert = errors.New("not a car advert")
)

// Service holds shared dependencies. Business rules live in this package;
// handlers only translate HTTP.
type Service struct {
	Store    *repositories.Store
	Cfg      *config.Config
	Cloud    *cloudinary.Service
	Notifier Notifier
	// Queue carries work that must not run on the request path.
	Queue *Queue
}

// Notifier pushes real-time events. The WebSocket hub implements it; a no-op is
// used in tests.
type Notifier interface {
	SendToUser(userID string, payload interface{}) bool
}

func New(store *repositories.Store, cfg *config.Config, cloud *cloudinary.Service) *Service {
	// Eight workers keep the background load on MongoDB predictable no matter
	// how many people are browsing at once.
	return &Service{Store: store, Cfg: cfg, Cloud: cloud, Queue: NewQueue(8, 1024)}
}

// Stop drains background work during shutdown.
func (s *Service) Stop() {
	s.Queue.Stop()
}
