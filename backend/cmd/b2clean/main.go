// Command b2clean reports bucket photos that no listing or profile references
// any more, and deletes them only when asked.
//
//	go run ./cmd/b2clean                  # report only
//	go run ./cmd/b2clean -delete          # remove what the report listed
//	go run ./cmd/b2clean -min-age 72h     # be more cautious about fresh uploads
//
// It reads the bucket and MongoDB with the same configuration as the API, so run
// it where the API's environment variables are set (or with its .env file).
package main

import (
	"context"
	"flag"
	"fmt"
	"log"
	"os"
	"strings"
	"time"

	"github.com/kigalicarstrader/backend/internal/b2"
	"github.com/kigalicarstrader/backend/internal/config"
	"github.com/kigalicarstrader/backend/internal/database"
	"github.com/kigalicarstrader/backend/internal/repositories"
	"github.com/kigalicarstrader/backend/internal/storageaudit"
)

func main() {
	apply := flag.Bool("delete", false, "delete the orphaned objects (default: report only)")
	minAge := flag.Duration("min-age", 24*time.Hour, "only treat objects older than this as orphans")
	prefixes := flag.String("prefix", "vehicles/,avatars/", "comma-separated key prefixes to audit")
	flag.Parse()

	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("configuration: %v", err)
	}
	storage := b2.New(cfg.B2KeyID, cfg.B2AppKey, cfg.B2Bucket, cfg.B2Region, cfg.B2PublicURL)
	if !storage.Enabled() {
		log.Fatal("b2 is not configured: set B2_KEY_ID, B2_APPLICATION_KEY, B2_BUCKET and B2_REGION")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Minute)
	defer cancel()

	db, disconnect, err := database.Connect(ctx, cfg.MongoURI, cfg.MongoDatabase, cfg.MongoMaxPool)
	if err != nil {
		log.Fatalf("mongodb: %v", err)
	}
	defer func() { _ = disconnect(context.Background()) }()

	referenced, err := repositories.New(db).ReferencedUploadIDs(ctx)
	if err != nil {
		log.Fatalf("read references: %v", err)
	}

	var objects []b2.Object
	for _, prefix := range splitPrefixes(*prefixes) {
		found, err := storage.List(ctx, prefix)
		if err != nil {
			log.Fatalf("list %q: %v", prefix, err)
		}
		objects = append(objects, found...)
	}

	orphans := storageaudit.Find(objects, referenced, time.Now().UTC(), *minAge)

	mode := "report only"
	if *apply {
		mode = "DELETE"
	}
	fmt.Printf("bucket %s\nmode %s, objects older than %s, prefixes %s\n\n", cfg.B2Bucket, mode, minAge.String(), *prefixes)
	fmt.Printf("scanned %d objects; %d image ids still referenced; %d orphaned (%s)\n\n",
		len(objects), len(referenced), len(orphans), humanBytes(storageaudit.TotalBytes(orphans)))

	for _, orphan := range orphans {
		modified := "unknown"
		if !orphan.LastModified.IsZero() {
			modified = orphan.LastModified.Format(time.RFC3339)
		}
		fmt.Printf("ORPHAN\t%s\t%s\t%s\n", orphan.Key, humanBytes(orphan.Size), modified)
	}

	if !*apply {
		if len(orphans) == 0 {
			fmt.Println("\nNo orphaned objects found. Nothing to delete.")
			return
		}
		fmt.Printf("\nNothing was deleted. Re-run with -delete to remove these %d objects.\n", len(orphans))
		return
	}

	var deleted, failed int
	for _, orphan := range orphans {
		if err := storage.Delete(ctx, orphan.Key); err != nil {
			failed++
			fmt.Fprintf(os.Stderr, "FAILED\t%s\t%v\n", orphan.Key, err)
			continue
		}
		deleted++
	}
	fmt.Printf("\ndeleted %d of %d orphaned objects, %d failed\n", deleted, len(orphans), failed)
	if failed > 0 {
		os.Exit(1)
	}
}

func splitPrefixes(raw string) []string {
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, part := range parts {
		if trimmed := strings.TrimSpace(part); trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}

func humanBytes(n int64) string {
	const unit = 1024
	if n < unit {
		return fmt.Sprintf("%d B", n)
	}
	div, exp := int64(unit), 0
	for n >= div*unit && exp < 3 {
		div *= unit
		exp++
	}
	return fmt.Sprintf("%.1f %cB", float64(n)/float64(div), "KMGT"[exp])
}
