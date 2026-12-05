// Command expiryclean is the dry run for the expired-listing cleanup: it prints
// the cars the API's retention job would delete, and the photos that would go
// with them, without deleting anything.
//
//	go run ./cmd/expiryclean
//
// It reads MongoDB with the same configuration as the API, so run it where the
// API's environment variables are set (or with its .env file). The API removes
// these listings itself, every six hours, once they have been expired for more
// than 30 days.
package main

import (
	"context"
	"flag"
	"fmt"
	"log"
	"time"

	"github.com/kigalicarstrader/backend/internal/config"
	"github.com/kigalicarstrader/backend/internal/database"
	"github.com/kigalicarstrader/backend/internal/repositories"
	"github.com/kigalicarstrader/backend/internal/services"
)

func main() {
	flag.Parse()

	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("configuration: %v", err)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()

	db, disconnect, err := database.Connect(ctx, cfg.MongoURI, cfg.MongoDatabase, cfg.MongoMaxPool)
	if err != nil {
		log.Fatalf("mongodb: %v", err)
	}
	defer func() { _ = disconnect(context.Background()) }()

	// No upload clients: a plan never touches storage.
	svc := services.New(repositories.New(db), cfg, nil, nil)
	plan, err := svc.PlanExpiredListings(ctx)
	if err != nil {
		log.Fatalf("plan: %v", err)
	}

	cutoff := services.ExpiredListingCutoff(time.Now())
	fmt.Printf("dry run: nothing is deleted\nlistings that expired before %s are removed after %s\n\n",
		cutoff.Format(time.RFC3339), services.ExpiredListingGrace)

	if len(plan) == 0 {
		fmt.Println("nothing to delete: every expired listing is still inside the grace period.")
		return
	}

	photos := 0
	for _, listing := range plan {
		expired := "unknown"
		if listing.ExpiresAt != nil {
			expired = listing.ExpiresAt.UTC().Format(time.RFC3339)
		}
		fmt.Printf("%s  %d %s %s  seller %s  expired %s\n",
			listing.ID.Hex(), listing.Year, listing.Make, listing.Model, listing.SellerID.Hex(), expired)
		for _, photo := range listing.Photos {
			fmt.Printf("    photo %s\n", photo)
		}
		photos += len(listing.Photos)
	}

	fmt.Printf("\n%d listings would be deleted, with %d photos removed from storage.\n", len(plan), photos)
	fmt.Println("Run the API's retention job (or wait for its next six-hour pass) to apply this.")
}
