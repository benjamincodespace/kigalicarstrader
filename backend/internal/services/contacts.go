package services

import (
	"context"
	"strings"

	"go.mongodb.org/mongo-driver/bson/primitive"

	"github.com/kigalicarstrader/backend/internal/models"
	"github.com/kigalicarstrader/backend/internal/repositories"
)

// RecordSiteContact logs a call or WhatsApp tap from any page, so the admin can
// see how visitors reach for the phone. The path is kept trimmed to a site path.
func (s *Service) RecordSiteContact(ctx context.Context, channel, path, vehicleID string, userID primitive.ObjectID) error {
	// "install" counts a tap on an "Install app" button.
	if channel != "call" && channel != "whatsapp" && channel != "install" {
		return ErrInvalid
	}
	path = strings.TrimSpace(path)
	if len([]rune(path)) > 200 {
		path = string([]rune(path)[:200])
	}
	// Only a same-site path is useful; anything else (or a host) is dropped.
	if !strings.HasPrefix(path, "/") || strings.HasPrefix(path, "//") {
		path = ""
	}
	event := &models.ContactEvent{Channel: channel, Path: path}
	// A tap on a car page also counts for that listing's own analytics.
	if id, err := primitive.ObjectIDFromHex(strings.TrimSpace(vehicleID)); err == nil {
		event.VehicleID = id
	}
	if userID != primitive.NilObjectID {
		event.UserID = &userID
	}
	return s.Store.RecordContact(ctx, event)
}

// ContactEvents returns the newest taps and their totals for the admin tracker.
func (s *Service) ContactEvents(ctx context.Context, limit int64) ([]models.ContactEvent, repositories.ContactStats, error) {
	if limit <= 0 || limit > 200 {
		limit = 100
	}
	events, err := s.Store.SiteContactEvents(ctx, limit)
	if err != nil {
		return nil, repositories.ContactStats{}, err
	}
	stats, err := s.Store.ContactStats(ctx)
	if err != nil {
		return events, repositories.ContactStats{}, err
	}
	return events, stats, nil
}
