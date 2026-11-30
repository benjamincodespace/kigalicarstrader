package repositories

import (
	"testing"

	"go.mongodb.org/mongo-driver/bson"

	"github.com/kigalicarstrader/backend/internal/models"
)

func TestActiveFilterExcludesExpiredListings(t *testing.T) {
	filter := VehicleFilter{Status: models.StatusActive, Q: "rav4"}.bson()

	if filter["status"] != models.StatusActive {
		t.Fatalf("status filter missing: %v", filter["status"])
	}
	if _, ok := filter["$or"]; !ok {
		t.Fatal("search term filter missing")
	}
	and, ok := filter["$and"].(bson.A)
	if !ok || len(and) == 0 {
		t.Fatalf("expiry rule missing from active filter: %v", filter["$and"])
	}
	expiry, ok := and[0].(bson.M)["$or"].(bson.A)
	if !ok || len(expiry) != 3 {
		t.Fatalf("unexpected expiry clause: %v", and[0])
	}
}

func TestSoldFilterKeepsEveryListing(t *testing.T) {
	filter := VehicleFilter{Status: models.StatusSold}.bson()
	if _, ok := filter["$and"]; ok {
		t.Fatalf("sold listings must not be filtered by expiry: %v", filter)
	}
}
