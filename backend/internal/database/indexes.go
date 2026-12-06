package database

import (
	"context"
	"fmt"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"

	"github.com/kigalicarstrader/backend/internal/models"
)

type indexSpec struct {
	collection string
	keys       bson.D
	unique     bool
	name       string
	// ttl turns the index into a TTL index: MongoDB deletes a document this
	// long after its indexed date. Zero means a plain index.
	ttl time.Duration
}

// options applies the uniqueness and expiry of a spec.
func (s indexSpec) options() *options.IndexOptions {
	opts := options.Index().SetName(s.name).SetUnique(s.unique)
	if s.ttl > 0 {
		opts.SetExpireAfterSeconds(int32(s.ttl.Seconds()))
	}
	return opts
}

// EnsureIndexes creates every index the application depends on and is safe to
// run on each boot.
func EnsureIndexes(ctx context.Context, db *mongo.Database) error {
	specs := indexSpecs()

	for _, s := range specs {
		_, err := db.Collection(s.collection).Indexes().CreateOne(ctx, mongo.IndexModel{
			Keys:    s.keys,
			Options: s.options(),
		})
		if err != nil {
			return fmt.Errorf("create index %s on %s: %w", s.name, s.collection, err)
		}
	}

	if err := ensureValidators(ctx, db); err != nil {
		return err
	}

	// Accounts created before notification preferences existed get the defaults.
	defaults := models.DefaultNotificationPreferences().BSON()
	_, err := db.Collection("users").UpdateMany(ctx,
		bson.M{"notificationPrefsConfigured": bson.M{"$ne": true}},
		bson.M{"$set": bson.M{"notificationPreferences": defaults, "notificationPrefsConfigured": true}},
	)
	if err != nil {
		return fmt.Errorf("backfill notification preferences: %w", err)
	}
	return nil
}

// indexSpecs is the single list of indexes the application depends on.
func indexSpecs() []indexSpec {
	return []indexSpec{
		{"users", bson.D{{Key: "phone", Value: 1}}, true, "uniq_phone", 0},
		{"users", bson.D{{Key: "createdAt", Value: -1}}, false, "created_desc", 0},
		{"vehicles", bson.D{{Key: "status", Value: 1}, {Key: "createdAt", Value: -1}}, false, "status_created", 0},
		{"vehicles", bson.D{{Key: "sellerId", Value: 1}, {Key: "createdAt", Value: -1}}, false, "seller_created", 0},
		{"vehicles", bson.D{{Key: "priceRwf", Value: 1}}, false, "price", 0},
		{"vehicles", bson.D{{Key: "featured", Value: -1}, {Key: "createdAt", Value: -1}}, false, "featured_created", 0},
		// Browsing always filters on status and sorts featured-first, newest-first.
		// Without this index MongoDB sorts the whole match in memory and fails
		// once the collection outgrows the in-memory sort limit, which is how a
		// busy listing feed starts returning 500s.
		{"vehicles", bson.D{{Key: "status", Value: 1}, {Key: "featured", Value: -1}, {Key: "createdAt", Value: -1}}, false, "status_featured_created", 0},
		{"vehicles", bson.D{{Key: "status", Value: 1}, {Key: "condition", Value: 1}, {Key: "createdAt", Value: -1}}, false, "status_condition_created", 0},
		{"vehicles", bson.D{{Key: "status", Value: 1}, {Key: "priceRwf", Value: 1}}, false, "status_price_asc", 0},
		{"vehicles", bson.D{{Key: "status", Value: 1}, {Key: "priceRwf", Value: -1}}, false, "status_price_desc", 0},
		{"vehicles", bson.D{{Key: "status", Value: 1}, {Key: "views", Value: -1}}, false, "status_views", 0},
		// The retention job looks for listings that expired before a cutoff;
		// without this it scans every car four times a day.
		{"vehicles", bson.D{{Key: "expiresAt", Value: 1}}, false, "expires_at", 0},
		{"favorites", bson.D{{Key: "userId", Value: 1}, {Key: "vehicleId", Value: 1}}, true, "uniq_user_vehicle", 0},
		{"favorites", bson.D{{Key: "vehicleId", Value: 1}}, false, "vehicle", 0},
		{"dislikes", bson.D{{Key: "userId", Value: 1}, {Key: "vehicleId", Value: 1}}, true, "uniq_user_vehicle_dislike", 0},
		{"dislikes", bson.D{{Key: "userId", Value: 1}, {Key: "createdAt", Value: -1}}, false, "user_created", 0},
		{"dislikes", bson.D{{Key: "vehicleId", Value: 1}}, false, "vehicle", 0},
		{"notifications", bson.D{{Key: "userId", Value: 1}, {Key: "read", Value: 1}, {Key: "createdAt", Value: -1}}, false, "user_read_created", 0},
		{"comments", bson.D{{Key: "vehicleId", Value: 1}, {Key: "createdAt", Value: -1}}, false, "vehicle_created", 0},
		{"comments", bson.D{{Key: "parentCommentId", Value: 1}, {Key: "createdAt", Value: 1}}, false, "parent_created", 0},
		{"reports", bson.D{{Key: "targetType", Value: 1}, {Key: "targetId", Value: 1}, {Key: "status", Value: 1}}, false, "target_status", 0},
		{"reports", bson.D{{Key: "reporterId", Value: 1}, {Key: "targetType", Value: 1}, {Key: "targetId", Value: 1}, {Key: "status", Value: 1}}, false, "reporter_target_status", 0},
		{"saved_searches", bson.D{{Key: "userId", Value: 1}, {Key: "createdAt", Value: -1}}, false, "user_created", 0},
		{"notifications", bson.D{{Key: "userId", Value: 1}, {Key: "type", Value: 1}, {Key: "vehicleId", Value: 1}}, false, "user_type_vehicle", 0},
		{"reviews", bson.D{{Key: "sellerId", Value: 1}, {Key: "createdAt", Value: -1}}, false, "seller_created", 0},
		{"reviews", bson.D{{Key: "reviewerId", Value: 1}, {Key: "sellerId", Value: 1}}, true, "uniq_reviewer_seller", 0},
		{"vehicle_views", bson.D{{Key: "vehicleId", Value: 1}, {Key: "createdAt", Value: -1}}, false, "vehicle_created", 0},
		{"contact_events", bson.D{{Key: "vehicleId", Value: 1}, {Key: "createdAt", Value: -1}}, false, "vehicle_created", 0},
		// Contact stats read the whole collection and the admin list sorts it by
		// createdAt, which had no supporting index before.
		{"contact_events", bson.D{{Key: "createdAt", Value: 1}}, false, "ttl_contact_created", 365 * 24 * time.Hour},
		// The seller trend filters views by createdAt; the TTL keeps that history
		// bounded so the aggregation cannot grow with the site's whole lifetime.
		{"vehicle_views", bson.D{{Key: "createdAt", Value: 1}}, false, "ttl_view_created", 180 * 24 * time.Hour},
		// The bell only shows recent activity; older rows are dead weight.
		{"notifications", bson.D{{Key: "createdAt", Value: 1}}, false, "ttl_notification_created", 90 * 24 * time.Hour},
		// A browser that has not saved anything for half a year is not coming
		// back to that list; saving again refreshes createdAt.
		{"device_favorites", bson.D{{Key: "createdAt", Value: 1}}, false, "ttl_device_favorite_created", 180 * 24 * time.Hour},
		// New-listing fan-out looks users up by this preference, which used to
		// scan the whole users collection.
		{"users", bson.D{{Key: "notificationPreferences.newListings", Value: 1}}, false, "pref_new_listings", 0},
		// One row per saved car per browser, plus the newest-first read.
		{"device_favorites", bson.D{{Key: "deviceId", Value: 1}, {Key: "vehicleId", Value: 1}}, true, "uniq_device_vehicle", 0},
		{"device_favorites", bson.D{{Key: "deviceId", Value: 1}, {Key: "createdAt", Value: -1}}, false, "device_created", 0},
	}
}

// ensureValidators applies server-side schema validation so invalid documents
// are rejected even if a client bypasses the API.
func ensureValidators(ctx context.Context, db *mongo.Database) error {
	for col, v := range collectionValidators() {
		err := db.RunCommand(ctx, bson.D{
			{Key: "collMod", Value: col},
			{Key: "validator", Value: v},
			{Key: "validationLevel", Value: "moderate"},
		}).Err()
		if err != nil {
			return fmt.Errorf("apply validator on %s: %w", col, err)
		}
	}
	return nil
}

// collectionValidators is the schema each collection accepts. It is a
// function so the tests can check a document against exactly what is
// installed on the deployment.
func collectionValidators() map[string]bson.M {
	return map[string]bson.M{
		"users": {
			"$jsonSchema": bson.M{
				"bsonType": "object",
				"required": []string{"name", "phone", "passwordHash", "role", "createdAt"},
				"properties": bson.M{
					"name":         bson.M{"bsonType": "string", "minLength": 2, "maxLength": 80},
					"phone":        bson.M{"bsonType": "string", "minLength": 9, "maxLength": 16},
					"passwordHash": bson.M{"bsonType": "string"},
					"role":         bson.M{"enum": []string{"user", "admin"}},
				},
			},
		},
		"vehicles": {
			"$jsonSchema": bson.M{
				"bsonType": "object",
				// A listing can be published from photos alone, so only the fields the
				// API always writes are required. Making brand, model, year or price
				// required here rejected those listings with a validation error, which
				// reached the browser as an opaque 500.
				"required": []string{"sellerId", "condition", "status", "createdAt"},
				"properties": bson.M{
					// Empty when the seller did not give them; the card falls back to a
					// placeholder title.
					"make":  bson.M{"bsonType": "string", "maxLength": 60},
					"model": bson.M{"bsonType": "string", "maxLength": 60},
					// 0 means "not specified": the API writes it, so it has to be valid.
					// Any other year keeps the range the API itself accepts, so a
					// client that bypasses the API cannot store 1800 either.
					"year": bson.M{"anyOf": []bson.M{
						{"bsonType": "int", "minimum": 0, "maximum": 0},
						{"bsonType": "int", "minimum": 1950, "maximum": 2100},
					}},
					// 0 means "price on request".
					"priceRwf":  bson.M{"bsonType": "long", "minimum": 0},
					"condition": bson.M{"enum": []string{"new", "used"}},
					"status":    bson.M{"enum": []string{"active", "sold", "pending", "hidden"}},
				},
			},
		},
	}
}
