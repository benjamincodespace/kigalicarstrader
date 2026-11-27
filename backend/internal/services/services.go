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
)

// Service holds shared dependencies. Business rules live in this package;
// handlers only translate HTTP.
type Service struct {
	Store    *repositories.Store
	Cfg      *config.Config
	Cloud    *cloudinary.Service
	Notifier Notifier
}

// Notifier pushes real-time events. The WebSocket hub implements it; a no-op is
// used in tests.
type Notifier interface {
	SendToUser(userID string, payload interface{}) bool
}

func New(store *repositories.Store, cfg *config.Config, cloud *cloudinary.Service) *Service {
	return &Service{Store: store, Cfg: cfg, Cloud: cloud}
}
