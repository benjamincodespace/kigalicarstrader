package services

import (
	"context"
	"log"
	"time"

	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
)

const (
	// ExpiredListingGrace is how long a listing stays after it expires. A month
	// is enough for a seller to edit the car and put it back on the market
	// before the listing and its photos are removed for good.
	ExpiredListingGrace = 30 * 24 * time.Hour
	// expiredListingBatch bounds how many listings one cleanup pass loads.
	expiredListingBatch = 100
)

// ExpiredListingCutoff is the newest expiry date a listing can have and still be
// cleaned up at now.
func ExpiredListingCutoff(now time.Time) time.Time {
	return now.UTC().Add(-ExpiredListingGrace)
}

// CleanExpiredListings permanently removes unsold listings that expired more
// than a month ago, together with their photos and the rows that point at them.
// Sold cars stay: the seller dashboard counts them as history.
func (s *Service) CleanExpiredListings(ctx context.Context) (int, error) {
	cutoff := ExpiredListingCutoff(time.Now())
	removed := 0

	for {
		expired, err := s.Store.ExpiredVehiclesBefore(ctx, cutoff, expiredListingBatch)
		if err != nil {
			return removed, err
		}
		if len(expired) == 0 {
			return removed, nil
		}

		removedInBatch := 0
		for _, candidate := range expired {
			deleted, err := s.Store.DeleteVehicle(ctx, candidate.ID, primitive.NilObjectID)
			if err == mongo.ErrNoDocuments {
				// Already gone (deleted by its seller mid-pass).
				continue
			}
			if err != nil {
				log.Printf("cleanup: delete expired vehicle %s: %v", candidate.ID.Hex(), err)
				continue
			}
			// Photos live in storage, not in Mongo; remove them too so a listing
			// that leaves the site stops costing bandwidth.
			for _, img := range deleted.Images {
				s.enqueueUploadDelete(img.PublicID, "expired vehicle "+candidate.ID.Hex())
			}
			if err := s.Store.DeleteVehicleDependents(ctx, candidate.ID); err != nil {
				log.Printf("cleanup: dependents of expired vehicle %s: %v", candidate.ID.Hex(), err)
			}
			removed++
			removedInBatch++
		}

		// Stop on a short batch, or when the whole batch failed to delete, so a
		// transient database problem cannot spin here forever.
		if len(expired) < expiredListingBatch || removedInBatch == 0 {
			return removed, nil
		}
	}
}
