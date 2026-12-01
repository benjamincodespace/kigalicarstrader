package database

import (
	"context"
	"fmt"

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
}

// EnsureIndexes creates every index the application depends on and is safe to
// run on each boot.
func EnsureIndexes(ctx context.Context, db *mongo.Database) error {
	specs := []indexSpec{
		{"users", bson.D{{Key: "phone", Value: 1}}, true, "uniq_phone"},
		{"users", bson.D{{Key: "createdAt", Value: -1}}, false, "created_desc"},
		{"vehicles", bson.D{{Key: "status", Value: 1}, {Key: "createdAt", Value: -1}}, false, "status_created"},
		{"vehicles", bson.D{{Key: "sellerId", Value: 1}, {Key: "createdAt", Value: -1}}, false, "seller_created"},
		{"vehicles", bson.D{{Key: "priceRwf", Value: 1}}, false, "price"},
		{"vehicles", bson.D{{Key: "featured", Value: -1}, {Key: "createdAt", Value: -1}}, false, "featured_created"},
		// Browsing always filters on status and sorts featured-first, newest-first.
		// Without this index MongoDB sorts the whole match in memory and fails
		// once the collection outgrows the in-memory sort limit, which is how a
		// busy listing feed starts returning 500s.
		{"vehicles", bson.D{{Key: "status", Value: 1}, {Key: "featured", Value: -1}, {Key: "createdAt", Value: -1}}, false, "status_featured_created"},
		{"vehicles", bson.D{{Key: "status", Value: 1}, {Key: "condition", Value: 1}, {Key: "createdAt", Value: -1}}, false, "status_condition_created"},
		{"vehicles", bson.D{{Key: "status", Value: 1}, {Key: "priceRwf", Value: 1}}, false, "status_price_asc"},
		{"vehicles", bson.D{{Key: "status", Value: 1}, {Key: "priceRwf", Value: -1}}, false, "status_price_desc"},
		{"vehicles", bson.D{{Key: "status", Value: 1}, {Key: "views", Value: -1}}, false, "status_views"},
		{"favorites", bson.D{{Key: "userId", Value: 1}, {Key: "vehicleId", Value: 1}}, true, "uniq_user_vehicle"},
		{"favorites", bson.D{{Key: "vehicleId", Value: 1}}, false, "vehicle"},
		{"dislikes", bson.D{{Key: "userId", Value: 1}, {Key: "vehicleId", Value: 1}}, true, "uniq_user_vehicle_dislike"},
		{"dislikes", bson.D{{Key: "userId", Value: 1}, {Key: "createdAt", Value: -1}}, false, "user_created"},
		{"dislikes", bson.D{{Key: "vehicleId", Value: 1}}, false, "vehicle"},
		{"conversations", bson.D{{Key: "participants", Value: 1}, {Key: "lastMessageAt", Value: -1}}, false, "participants_recent"},
		{"messages", bson.D{{Key: "conversationId", Value: 1}, {Key: "createdAt", Value: 1}}, false, "conversation_created"},
		// Unread badges are read on every page load for every signed-in user.
		{"messages", bson.D{{Key: "conversationId", Value: 1}, {Key: "readBy", Value: 1}}, false, "conversation_read"},
		{"notifications", bson.D{{Key: "userId", Value: 1}, {Key: "read", Value: 1}, {Key: "createdAt", Value: -1}}, false, "user_read_created"},
		{"comments", bson.D{{Key: "vehicleId", Value: 1}, {Key: "createdAt", Value: -1}}, false, "vehicle_created"},
		{"comments", bson.D{{Key: "parentCommentId", Value: 1}, {Key: "createdAt", Value: 1}}, false, "parent_created"},
		{"reports", bson.D{{Key: "targetType", Value: 1}, {Key: "targetId", Value: 1}, {Key: "status", Value: 1}}, false, "target_status"},
		{"reports", bson.D{{Key: "reporterId", Value: 1}, {Key: "targetType", Value: 1}, {Key: "targetId", Value: 1}, {Key: "status", Value: 1}}, false, "reporter_target_status"},
		{"saved_searches", bson.D{{Key: "userId", Value: 1}, {Key: "createdAt", Value: -1}}, false, "user_created"},
		{"notifications", bson.D{{Key: "userId", Value: 1}, {Key: "type", Value: 1}, {Key: "vehicleId", Value: 1}}, false, "user_type_vehicle"},
		{"reviews", bson.D{{Key: "sellerId", Value: 1}, {Key: "createdAt", Value: -1}}, false, "seller_created"},
		{"reviews", bson.D{{Key: "reviewerId", Value: 1}, {Key: "sellerId", Value: 1}}, true, "uniq_reviewer_seller"},
		{"vehicle_views", bson.D{{Key: "vehicleId", Value: 1}, {Key: "createdAt", Value: -1}}, false, "vehicle_created"},
		{"contact_events", bson.D{{Key: "vehicleId", Value: 1}, {Key: "createdAt", Value: -1}}, false, "vehicle_created"},
	}

	for _, s := range specs {
		_, err := db.Collection(s.collection).Indexes().CreateOne(ctx, mongo.IndexModel{
			Keys:    s.keys,
			Options: options.Index().SetName(s.name).SetUnique(s.unique),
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

// ensureValidators applies server-side schema validation so invalid documents
// are rejected even if a client bypasses the API.
func ensureValidators(ctx context.Context, db *mongo.Database) error {
	validators := map[string]bson.M{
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
				"required": []string{"sellerId", "make", "model", "year", "priceRwf", "condition", "status", "createdAt"},
				"properties": bson.M{
					"make":      bson.M{"bsonType": "string", "minLength": 1, "maxLength": 60},
					"model":     bson.M{"bsonType": "string", "minLength": 1, "maxLength": 60},
					"year":      bson.M{"bsonType": "int", "minimum": 1950, "maximum": 2100},
					"priceRwf":  bson.M{"bsonType": "long", "minimum": 1},
					"condition": bson.M{"enum": []string{"new", "used"}},
					"status":    bson.M{"enum": []string{"active", "sold", "pending", "hidden"}},
				},
			},
		},
		"messages": {
			"$jsonSchema": bson.M{
				"bsonType": "object",
				"required": []string{"conversationId", "senderId", "body", "createdAt"},
				"properties": bson.M{
					"body": bson.M{"bsonType": "string", "minLength": 1, "maxLength": 4000},
				},
			},
		},
	}

	for col, v := range validators {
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
