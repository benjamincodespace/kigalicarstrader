// Command mediabackfill rewrites listing photos that were saved with the
// bucket's own address so they point at the site's media route instead.
//
// Uploads used to store whatever the signature answered with, and while the
// public address was proven that was https://<bucket>.s3.<region>.backblazeb2.com/...
// A listing carrying that address asks the visitor's phone to reach storage
// directly, so a phone whose network cannot reach (or trust) that host shows a
// broken photo while the same listing works on another phone. New uploads save
// /api/v1/media/<key>; this command moves the listings saved before that.
//
//	go run ./cmd/mediabackfill             # report only, rewrites nothing
//	go run ./cmd/mediabackfill -limit 0    # print every rewrite it found
//	go run ./cmd/mediabackfill -apply      # rewrite the stored URLs
//
// It reads MongoDB with the same configuration as the API, so run it where the
// API's environment variables are set (or with its .env file). B2_BUCKET is
// needed to know which bucket path belongs to this deployment; no bucket
// credentials are used.
package main

import (
	"context"
	"flag"
	"fmt"
	"log"
	"net/url"
	"os"
	"path"
	"strings"
	"time"

	"go.mongodb.org/mongo-driver/bson"

	"github.com/kigalicarstrader/backend/internal/b2"
	"github.com/kigalicarstrader/backend/internal/config"
	"github.com/kigalicarstrader/backend/internal/database"
	"github.com/kigalicarstrader/backend/internal/handlers"
	"github.com/kigalicarstrader/backend/internal/models"
)

// mediaFolders are the object prefixes the upload route can create. A URL whose
// key falls outside them is not a listing photo and is left untouched.
var mediaFolders = []string{"vehicles/", "avatars/", "announcements/"}

// converter turns a stored photo address into the site's relative media path.
type converter struct {
	bucket string
	// publicBase is B2_PUBLIC_URL as configured, used to recognise a CDN in
	// front of the bucket as well as the bucket's own hosts.
	publicBase string
}

// rewrite returns the media path for a stored bucket address. ok is false when
// the address is not one this deployment serves from its bucket, which is the
// answer for the site's own relative links, seeded demo photos, and the legacy
// Cloudinary assets: those must not be touched.
func (c converter) rewrite(raw string) (next string, ok bool) {
	raw = strings.TrimSpace(raw)
	if raw == "" || strings.HasPrefix(raw, "/") || !isRemote(raw) {
		return "", false
	}
	parsed, err := url.Parse(raw)
	if err != nil || parsed.Host == "" {
		return "", false
	}
	key, ok := c.keyFromURL(parsed)
	if !ok || !validKey(key) {
		return "", false
	}
	return handlers.MediaPath(key), true
}

// keyFromURL extracts the object key from the three addresses a bucket photo
// can have: the path-style S3 host (/<bucket>/<key>), Backblaze's download host
// (/file/<bucket>/<key>), the virtual-hosted form (<bucket>.s3.<region>/<key>),
// and a CDN or public base configured in B2_PUBLIC_URL.
func (c converter) keyFromURL(parsed *url.URL) (string, bool) {
	host := strings.ToLower(parsed.Hostname())
	trimmed := strings.TrimPrefix(parsed.EscapedPath(), "/")

	if baseKey, ok := c.keyFromPublicBase(parsed); ok {
		return decodeKey(baseKey)
	}
	if !strings.HasSuffix(host, ".backblazeb2.com") {
		return "", false
	}
	label := strings.TrimSuffix(host, ".backblazeb2.com")

	switch {
	case strings.HasPrefix(label, "s3."):
		// Path style: /<bucket>/<key>.
		bucket, key, found := strings.Cut(trimmed, "/")
		if !found || !strings.EqualFold(bucket, c.bucket) {
			return "", false
		}
		return decodeKey(key)
	case isDownloadHost(label):
		// https://f001.backblazeb2.com/file/<bucket>/<key>.
		parts := strings.SplitN(trimmed, "/", 3)
		if len(parts) != 3 || parts[0] != "file" || !strings.EqualFold(parts[1], c.bucket) {
			return "", false
		}
		return decodeKey(parts[2])
	default:
		// Virtual hosted: <bucket>.s3.<region>.backblazeb2.com/<key>.
		if !strings.HasPrefix(strings.ToLower(label), strings.ToLower(c.bucket)+".") {
			return "", false
		}
		return decodeKey(trimmed)
	}
}

// keyFromPublicBase strips the configured public address (a bucket URL, or a CDN
// in front of it) from the stored address. Only the same host is matched, so a
// foreign CDN that happens to share a path is never rewritten.
func (c converter) keyFromPublicBase(u *url.URL) (string, bool) {
	base := strings.TrimRight(strings.TrimSpace(c.publicBase), "/")
	if base == "" {
		return "", false
	}
	parsed, err := url.Parse(base)
	if err != nil || parsed.Host == "" || !strings.EqualFold(parsed.Host, u.Host) {
		return "", false
	}
	root := strings.Trim(parsed.EscapedPath(), "/")
	escaped := strings.TrimPrefix(u.EscapedPath(), "/")
	if root == "" {
		// A bare host: a custom domain or CDN serves keys from its root, while
		// Backblaze's own hosts keep the bucket in the path.
		for _, prefix := range []string{c.bucket, "file/" + c.bucket} {
			if key, found := strings.CutPrefix(escaped, prefix+"/"); found {
				return key, true
			}
		}
		return escaped, escaped != ""
	}
	key, found := strings.CutPrefix(escaped, root+"/")
	return key, found
}

// validKey accepts only the object names the upload route can create, so a
// foreign host or an unexpected path is never turned into a media link.
func validKey(key string) bool {
	if key == "" {
		return false
	}
	folder := false
	for _, prefix := range mediaFolders {
		if strings.HasPrefix(key, prefix) {
			folder = true
			break
		}
	}
	if !folder {
		return false
	}
	_, ok := b2.ContentType(path.Ext(key))
	return ok
}

// decodeKey undoes the segment escaping the API applies when it builds an
// address, so the stored key matches the object name exactly.
func decodeKey(raw string) (string, bool) {
	if decoded, err := url.PathUnescape(raw); err == nil {
		return decoded, true
	}
	return raw, true
}

// isRemote reports whether an address points at another host, which is what the
// command exists to fix; a relative link already follows the site's origin.
func isRemote(raw string) bool {
	return strings.HasPrefix(raw, "http://") || strings.HasPrefix(raw, "https://")
}

// isDownloadHost matches Backblaze's friendly download hosts, f001 … f999.
func isDownloadHost(label string) bool {
	if len(label) < 2 || label[0] != 'f' {
		return false
	}
	for _, r := range label[1:] {
		if r < '0' || r > '9' {
			return false
		}
	}
	return true
}

func main() {
	apply := flag.Bool("apply", false, "rewrite the stored URLs (default: report only)")
	limit := flag.Int("limit", 50, "how many rewrites to print (0 prints all)")
	flag.Parse()

	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("configuration: %v", err)
	}
	conv := converter{bucket: strings.TrimSpace(cfg.B2Bucket), publicBase: cfg.B2PublicURL}
	if conv.bucket == "" {
		log.Fatal("B2_BUCKET is empty: set it to the bucket the API writes photos to")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Minute)
	defer cancel()

	db, disconnect, err := database.Connect(ctx, cfg.MongoURI, cfg.MongoDatabase, cfg.MongoMaxPool)
	if err != nil {
		log.Fatalf("mongodb: %v", err)
	}
	defer func() { _ = disconnect(context.Background()) }()

	collection := db.Collection("vehicles")
	cursor, err := collection.Find(ctx, bson.M{"images": bson.M{"$ne": bson.A{}}})
	if err != nil {
		log.Fatalf("read listings: %v", err)
	}
	defer cursor.Close(ctx)

	mode := "report only"
	if *apply {
		mode = "REWRITE"
	}
	fmt.Printf("database %s, bucket %s\nmode %s\n\n", cfg.MongoDatabase, conv.bucket, mode)

	var scanned, changed, listings, leftAlone, failed int
	for cursor.Next(ctx) {
		var vehicle models.Vehicle
		if err := cursor.Decode(&vehicle); err != nil {
			log.Printf("decode listing: %v", err)
			continue
		}
		scanned++

		images := make([]models.Image, len(vehicle.Images))
		copy(images, vehicle.Images)
		vehicleChanges := 0

		for i, image := range images {
			next, ok := conv.rewrite(image.URL)
			if !ok {
				if isRemote(image.URL) {
					leftAlone++
				}
				continue
			}
			if next == image.URL {
				continue
			}
			images[i].URL = next
			changed++
			vehicleChanges++
			if *limit == 0 || changed <= *limit {
				fmt.Printf("REWRITE\t%s\t%s %s (%d)\t#%d\t%s\t->\t%s\n",
					vehicle.ID.Hex(), vehicle.Make, vehicle.Model, vehicle.Year, i+1, image.URL, next)
			}
		}

		if vehicleChanges == 0 {
			continue
		}
		listings++
		if !*apply {
			continue
		}
		if _, err := collection.UpdateOne(ctx,
			bson.M{"_id": vehicle.ID},
			bson.M{"$set": bson.M{"images": images}},
		); err != nil {
			failed++
			fmt.Fprintf(os.Stderr, "FAILED\t%s\t%v\n", vehicle.ID.Hex(), err)
		}
	}

	if err := cursor.Err(); err != nil {
		log.Fatalf("walk listings: %v", err)
	}

	fmt.Printf("\nscanned %d listing(s); %d photo(s) on %d listing(s) pointed at storage; %d photo(s) on another host left alone\n",
		scanned, changed, listings, leftAlone)
	if *limit > 0 && changed > *limit {
		fmt.Printf("showing the first %d of %d rewrites; -limit 0 prints all\n", *limit, changed)
	}

	switch {
	case changed == 0:
		fmt.Println("\nNo stored photo points at the bucket. Nothing to rewrite.")
	case !*apply:
		fmt.Printf("\nNothing was rewritten. Re-run with -apply to rewrite these %d photo(s).\n", changed)
	case failed > 0:
		fmt.Printf("\nrewrote %d photo(s) on %d listing(s), %d listing(s) failed\n", changed, listings, failed)
		os.Exit(1)
	default:
		fmt.Printf("\nrewrote %d photo(s) on %d listing(s)\n", changed, listings)
	}
}
