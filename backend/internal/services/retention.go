package services

import (
	"context"
	"log"
	"time"

	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"

	"github.com/kigalicarstrader/backend/internal/models"
)

const (
	// ExpiredListingGrace is how long a listing stays after it expires. A month
	// is enough for a seller to edit the car and put it back on the market
	// before the listing and its photos are removed for good.
	ExpiredListingGrace = 30 * 24 * time.Hour
	// expiredListingBatch bounds how many listings one cleanup pass loads.
	expiredListingBatch = 100
)

// retentionStore is the slice of the repository the cleanup needs. Keeping it an
// interface lets the pass run against a fake in tests and against the real store
// from the API or a command, without changing the cleanup itself.
type retentionStore interface {
	ExpiredVehiclesBefore(ctx context.Context, cutoff time.Time, after primitive.ObjectID, limit int64) ([]models.Vehicle, error)
	DeleteVehicle(ctx context.Context, id, sellerID primitive.ObjectID) (*models.Vehicle, error)
	DeleteVehicleDependents(ctx context.Context, vehicleID primitive.ObjectID) error
}

// ExpiredListing is one car the cleanup would remove, with the photos that would
// go with it. It is what a dry run prints.
type ExpiredListing struct {
	ID        primitive.ObjectID
	Make      string
	Model     string
	Year      int
	SellerID  primitive.ObjectID
	ExpiresAt *time.Time
	// Photos are the upload ids that would be deleted from B2 or Cloudinary.
	Photos []string
}

// ExpiredListingCutoff is the newest expiry date a listing can have and still be
// cleaned up at now.
func ExpiredListingCutoff(now time.Time) time.Time {
	return now.UTC().Add(-ExpiredListingGrace)
}

// PlanExpiredListings lists what CleanExpiredListings would delete right now,
// without changing anything. This is the dry run: same query, same grace period,
// no writes.
func (s *Service) PlanExpiredListings(ctx context.Context) ([]ExpiredListing, error) {
	return planExpiredListings(ctx, s.Store, time.Now())
}

// CleanExpiredListings permanently removes unsold listings that expired more
// than a month ago, together with their photos and the rows that point at them.
// Sold cars stay: the seller dashboard counts them as history.
func (s *Service) CleanExpiredListings(ctx context.Context) (int, error) {
	return cleanupExpiredListings(ctx, s.Store, s.enqueueUploadDelete, time.Now())
}

// planExpiredListings is the read-only pass behind PlanExpiredListings.
func planExpiredListings(ctx context.Context, store retentionStore, now time.Time) ([]ExpiredListing, error) {
	plan := make([]ExpiredListing, 0, expiredListingBatch)
	err := walkExpiredListings(ctx, store, now, func(v models.Vehicle) error {
		listing := ExpiredListing{
			ID:        v.ID,
			Make:      v.Make,
			Model:     v.Model,
			Year:      v.Year,
			SellerID:  v.SellerID,
			ExpiresAt: v.ExpiresAt,
		}
		for _, img := range v.Images {
			if img.PublicID != "" {
				listing.Photos = append(listing.Photos, img.PublicID)
			}
		}
		plan = append(plan, listing)
		return nil
	})
	return plan, err
}

// cleanupExpiredListings is the cleanup body, with the store, the photo queue
// and the clock passed in so every decision can be tested.
func cleanupExpiredListings(ctx context.Context, store retentionStore, queuePhoto func(publicID, what string), now time.Time) (int, error) {
	removed := 0
	err := walkExpiredListings(ctx, store, now, func(candidate models.Vehicle) error {
		deleted, err := store.DeleteVehicle(ctx, candidate.ID, primitive.NilObjectID)
		if err == mongo.ErrNoDocuments {
			// Already gone (deleted by its seller mid-pass).
			return nil
		}
		if err != nil {
			// One broken listing must not stop the others; the cursor still moves
			// on, so the pass cannot loop on the same page.
			log.Printf("cleanup: delete expired vehicle %s: %v", candidate.ID.Hex(), err)
			return nil
		}
		// Photos live in storage, not in Mongo; remove them too so a listing that
		// leaves the site stops costing bandwidth.
		for _, img := range deleted.Images {
			queuePhoto(img.PublicID, "expired vehicle "+candidate.ID.Hex())
		}
		if err := store.DeleteVehicleDependents(ctx, candidate.ID); err != nil {
			log.Printf("cleanup: dependents of expired vehicle %s: %v", candidate.ID.Hex(), err)
		}
		removed++
		return nil
	})
	return removed, err
}

// walkExpiredListings visits every unsold listing past the grace period, one
// page at a time, oldest id first. Both the dry run and the cleanup share it, so
// the report cannot drift from what is actually deleted.
func walkExpiredListings(ctx context.Context, store retentionStore, now time.Time, visit func(models.Vehicle) error) error {
	cutoff := ExpiredListingCutoff(now)
	after := primitive.NilObjectID

	for {
		batch, err := store.ExpiredVehiclesBefore(ctx, cutoff, after, expiredListingBatch)
		if err != nil {
			return err
		}
		if len(batch) == 0 {
			return nil
		}
		for _, candidate := range batch {
			// The query already excludes sold cars; this keeps that promise even if
			// the query is ever widened. A sold car is dashboard history and its
			// photos are part of the seller's record.
			if candidate.Status == models.StatusSold {
				continue
			}
			if err := visit(candidate); err != nil {
				return err
			}
		}
		after = batch[len(batch)-1].ID
		if len(batch) < expiredListingBatch {
			return nil
		}
	}
}
