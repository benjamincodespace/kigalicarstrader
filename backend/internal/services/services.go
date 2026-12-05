package services

import (
	"context"
	"errors"
	"log"
	"strings"
	"time"

	"github.com/kigalicarstrader/backend/internal/b2"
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
	Store *repositories.Store
	Cfg   *config.Config
	// Cloud is Cloudinary, kept only to delete photos uploaded before B2.
	Cloud *cloudinary.Service
	// B2 stores every new listing photo and avatar.
	B2       *b2.Service
	Notifier Notifier
	// Queue carries work that must not run on the request path.
	Queue *Queue
}

// Notifier pushes real-time events. The WebSocket hub implements it; a no-op is
// used in tests.
type Notifier interface {
	SendToUser(userID string, payload interface{}) bool
}

func New(store *repositories.Store, cfg *config.Config, cloud *cloudinary.Service, storage *b2.Service) *Service {
	// Eight workers keep the background load on MongoDB predictable no matter
	// how many people are browsing at once.
	return &Service{Store: store, Cfg: cfg, Cloud: cloud, B2: storage, Queue: NewQueue(8, 1024)}
}

// DeleteUpload removes a stored image wherever it lives: B2 keys carry the
// uploader's id, while photos from before the move are Cloudinary public ids.
func (s *Service) DeleteUpload(ctx context.Context, publicID string) error {
	if strings.HasPrefix(publicID, "kigalicarstrader/") {
		if s.Cloud == nil {
			return nil
		}
		return s.Cloud.Delete(ctx, publicID)
	}
	if s.B2 == nil {
		return nil
	}
	return s.B2.Delete(ctx, publicID)
}

// Stop drains background work during shutdown, up to the queue's deadline.
func (s *Service) Stop() {
	s.Queue.Stop()
}

// enqueueUploadDelete removes one stored image off the request path. Going
// through the queue means the delete is bounded like other background work and
// is drained on shutdown, so a restart does not leave the object behind.
func (s *Service) enqueueUploadDelete(publicID, what string) {
	if publicID == "" {
		return
	}
	if !s.Queue.Submit(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		if err := s.DeleteUpload(ctx, publicID); err != nil {
			log.Printf("delete image %s (%s): %v", publicID, what, err)
		}
	}) {
		// Shedding optional work is fine for a fan-out; for a photo delete it
		// means a paid-for object survives, so at least leave a trace.
		log.Printf("queue full: image %s (%s) was not deleted", publicID, what)
	}
}
