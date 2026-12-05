package services

import (
	"context"
	"fmt"
	"testing"
	"time"

	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"

	"github.com/kigalicarstrader/backend/internal/models"
)

func TestExpiredListingCutoff(t *testing.T) {
	now := time.Date(2026, 12, 5, 9, 30, 0, 0, time.UTC)

	got := ExpiredListingCutoff(now)
	want := now.Add(-30 * 24 * time.Hour)
	if !got.Equal(want) {
		t.Fatalf("cutoff = %s, want %s", got, want)
	}
	if ExpiredListingGrace != 30*24*time.Hour {
		t.Fatalf("grace = %s, want 720h", ExpiredListingGrace)
	}

	// A listing that expired yesterday must survive; one that expired 31 days ago
	// is past the cutoff and eligible for removal.
	yesterday := now.Add(-24 * time.Hour)
	longAgo := now.Add(-31 * 24 * time.Hour)
	if yesterday.Before(got) {
		t.Error("a listing that expired yesterday would be deleted")
	}
	if !longAgo.Before(got) {
		t.Error("a listing that expired 31 days ago would be kept")
	}
}

func TestExpiredListingCutoffUsesUTC(t *testing.T) {
	zone := time.FixedZone("CAT", 2*60*60)
	local := time.Date(2026, 12, 5, 11, 0, 0, 0, zone)

	got := ExpiredListingCutoff(local)
	if got.Location() != time.UTC {
		t.Fatalf("cutoff location = %s, want UTC", got.Location())
	}
	if !got.Equal(local.Add(-30 * 24 * time.Hour)) {
		t.Fatalf("cutoff = %s, want %s", got, local.Add(-30*24*time.Hour))
	}
}

// fakeRetentionStore hands out prepared batches and records what the cleanup
// asked of it. It never touches MongoDB.
type fakeRetentionStore struct {
	batches      [][]models.Vehicle
	searches     int
	cutoffs      []time.Time
	deleted      []primitive.ObjectID
	dependents   []primitive.ObjectID
	gone         map[primitive.ObjectID]bool
	deleteErr    map[primitive.ObjectID]error
	dependentErr error
}

func (f *fakeRetentionStore) ExpiredVehiclesBefore(_ context.Context, cutoff time.Time, limit int64) ([]models.Vehicle, error) {
	f.searches++
	f.cutoffs = append(f.cutoffs, cutoff)
	if f.searches > len(f.batches) {
		return nil, nil
	}
	batch := f.batches[f.searches-1]
	if limit > 0 && int64(len(batch)) > limit {
		batch = batch[:limit]
	}
	return batch, nil
}

func (f *fakeRetentionStore) DeleteVehicle(_ context.Context, id, _ primitive.ObjectID) (*models.Vehicle, error) {
	if err, ok := f.deleteErr[id]; ok {
		return nil, err
	}
	for _, batch := range f.batches {
		for _, v := range batch {
			if v.ID == id {
				if f.gone[id] {
					return nil, mongo.ErrNoDocuments
				}
				f.deleted = append(f.deleted, id)
				return &v, nil
			}
		}
	}
	return nil, mongo.ErrNoDocuments
}

func (f *fakeRetentionStore) DeleteVehicleDependents(_ context.Context, vehicleID primitive.ObjectID) error {
	f.dependents = append(f.dependents, vehicleID)
	return f.dependentErr
}

func expiredCar(status string, photos ...string) models.Vehicle {
	v := models.Vehicle{ID: primitive.NewObjectID(), Status: status}
	for _, p := range photos {
		v.Images = append(v.Images, models.Image{URL: fmt.Sprintf("https://cdn/%s.jpg", p), PublicID: p})
	}
	return v
}

func TestCleanExpiredListingsShortBatchStopsLoop(t *testing.T) {
	active := expiredCar(models.StatusActive, "veh/a", "veh/b")
	sold := expiredCar(models.StatusSold, "veh/sold")
	store := &fakeRetentionStore{batches: [][]models.Vehicle{{active, sold}}}

	queued := map[string]string{}
	removed, err := cleanupExpiredListings(context.Background(), store, func(publicID, what string) {
		queued[publicID] = what
	}, time.Date(2026, 12, 5, 12, 0, 0, 0, time.UTC))
	if err != nil {
		t.Fatalf("cleanup: %v", err)
	}

	if removed != 1 {
		t.Fatalf("removed = %d, want 1", removed)
	}
	if store.searches != 1 {
		t.Fatalf("store queried %d times for a short batch, want 1", store.searches)
	}
	if len(store.deleted) != 1 || store.deleted[0] != active.ID {
		t.Fatalf("deleted = %v, want only %s", store.deleted, active.ID.Hex())
	}
	if len(store.dependents) != 1 || store.dependents[0] != active.ID {
		t.Fatalf("dependents cleared for %v, want only %s", store.dependents, active.ID.Hex())
	}

	// Each photo of the deleted car is queued, with a reason naming the car.
	if len(queued) != 2 {
		t.Fatalf("queued %d photos, want 2: %v", len(queued), queued)
	}
	for _, id := range []string{"veh/a", "veh/b"} {
		what, ok := queued[id]
		if !ok {
			t.Fatalf("photo %s was not queued: %v", id, queued)
		}
		if want := "expired vehicle " + active.ID.Hex(); what != want {
			t.Errorf("photo %s queued as %q, want %q", id, what, want)
		}
	}

	// A sold car keeps its photos and its dependents.
	if _, ok := queued["veh/sold"]; ok {
		t.Error("a sold car's photo was queued for removal")
	}
	if store.deleted[0] == sold.ID {
		t.Error("a sold car was deleted")
	}
	if want := time.Date(2026, 11, 5, 12, 0, 0, 0, time.UTC); !store.cutoffs[0].Equal(want) {
		t.Errorf("cutoff = %s, want %s", store.cutoffs[0], want)
	}
}

func TestCleanExpiredListingsKeepsSoldCars(t *testing.T) {
	// Even if the query ever returns sold cars, the cleanup must not delete them.
	sold := expiredCar(models.StatusSold, "veh/sold-a", "veh/sold-b")
	store := &fakeRetentionStore{batches: [][]models.Vehicle{{sold}}}

	calls := 0
	removed, err := cleanupExpiredListings(context.Background(), store, func(_, _ string) { calls++ }, time.Now())
	if err != nil {
		t.Fatalf("cleanup: %v", err)
	}
	if removed != 0 || len(store.deleted) != 0 || len(store.dependents) != 0 {
		t.Fatalf("sold car was cleaned up: removed=%d deleted=%v dependents=%v", removed, store.deleted, store.dependents)
	}
	if calls != 0 {
		t.Fatalf("queued %d photos of a sold car, want 0", calls)
	}
	// Nothing could be removed, so the pass must stop rather than re-read the
	// same page forever.
	if store.searches != 1 {
		t.Fatalf("store queried %d times, want 1", store.searches)
	}
}

func TestCleanExpiredListingsDeletesEveryCarInBatch(t *testing.T) {
	first := expiredCar(models.StatusActive, "veh/1")
	second := expiredCar(models.StatusPending, "veh/2", "veh/3")
	third := expiredCar(models.StatusActive)
	store := &fakeRetentionStore{batches: [][]models.Vehicle{{first, second, third}}}

	queued := 0
	removed, err := cleanupExpiredListings(context.Background(), store, func(_, _ string) { queued++ }, time.Now())
	if err != nil {
		t.Fatalf("cleanup: %v", err)
	}
	if removed != 3 {
		t.Fatalf("removed = %d, want 3", removed)
	}
	if len(store.deleted) != 3 {
		t.Fatalf("deleted %d cars, want 3", len(store.deleted))
	}
	if len(store.dependents) != 3 {
		t.Fatalf("cleared dependents for %d cars, want 3", len(store.dependents))
	}
	if queued != 3 {
		t.Fatalf("queued %d photos, want 3", queued)
	}
}

func TestCleanExpiredListingsPagesThroughFullBatches(t *testing.T) {
	full := make([]models.Vehicle, 0, expiredListingBatch)
	for i := 0; i < expiredListingBatch; i++ {
		full = append(full, expiredCar(models.StatusActive))
	}
	tail := []models.Vehicle{expiredCar(models.StatusActive), expiredCar(models.StatusActive)}
	store := &fakeRetentionStore{batches: [][]models.Vehicle{full, tail}}

	removed, err := cleanupExpiredListings(context.Background(), store, func(_, _ string) {}, time.Now())
	if err != nil {
		t.Fatalf("cleanup: %v", err)
	}
	if removed != expiredListingBatch+len(tail) {
		t.Fatalf("removed = %d, want %d", removed, expiredListingBatch+len(tail))
	}
	if store.searches != 2 {
		t.Fatalf("store queried %d times, want 2", store.searches)
	}
}

func TestCleanExpiredListingsSkipsCarsDeletedMidPass(t *testing.T) {
	vanished := expiredCar(models.StatusActive, "veh/gone")
	store := &fakeRetentionStore{
		batches: [][]models.Vehicle{{vanished}},
		gone:    map[primitive.ObjectID]bool{vanished.ID: true},
	}

	queued := 0
	removed, err := cleanupExpiredListings(context.Background(), store, func(_, _ string) { queued++ }, time.Now())
	if err != nil {
		t.Fatalf("cleanup: %v", err)
	}
	if removed != 0 {
		t.Fatalf("removed = %d, want 0", removed)
	}
	if len(store.dependents) != 0 {
		t.Fatalf("cleared dependents for a car that was already gone: %v", store.dependents)
	}
	if queued != 0 {
		t.Fatalf("queued %d photos of a car that was already gone, want 0", queued)
	}
}

func TestCleanExpiredListingsKeepsGoingAfterOneFailure(t *testing.T) {
	broken := expiredCar(models.StatusActive, "veh/broken")
	healthy := expiredCar(models.StatusActive, "veh/healthy")
	store := &fakeRetentionStore{
		batches:   [][]models.Vehicle{{broken, healthy}},
		deleteErr: map[primitive.ObjectID]error{broken.ID: fmt.Errorf("mongo timeout")},
	}

	queued := map[string]bool{}
	removed, err := cleanupExpiredListings(context.Background(), store, func(publicID, _ string) { queued[publicID] = true }, time.Now())
	if err != nil {
		t.Fatalf("cleanup: %v", err)
	}
	if removed != 1 {
		t.Fatalf("removed = %d, want 1", removed)
	}
	if queued["veh/broken"] {
		t.Error("queued a photo of a car whose delete failed")
	}
	if !queued["veh/healthy"] {
		t.Error("stopped queueing photos after one failed car")
	}
}
