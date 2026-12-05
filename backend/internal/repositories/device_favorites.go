package repositories

import (
	"context"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"

	"github.com/kigalicarstrader/backend/internal/models"
)

func (s *Store) deviceFavorites() *mongo.Collection {
	return s.DB.Collection("device_favorites")
}

// ListDeviceFavorites returns one browser's saved cars, newest first.
func (s *Store) ListDeviceFavorites(ctx context.Context, deviceID string, limit int64) ([]models.DeviceFavorite, error) {
	if limit <= 0 {
		limit = 120
	}
	opts := options.Find().
		SetSort(bson.D{{Key: "createdAt", Value: -1}}).
		SetLimit(limit)
	cur, err := s.deviceFavorites().Find(ctx, bson.M{"deviceId": deviceID}, opts)
	if err != nil {
		return nil, err
	}
	defer cur.Close(ctx)
	out := make([]models.DeviceFavorite, 0, limit)
	if err := cur.All(ctx, &out); err != nil {
		return nil, err
	}
	return out, nil
}

// UpsertDeviceFavorite saves the card, or refreshes it and moves it to the top
// when this browser already saved the same car.
func (s *Store) UpsertDeviceFavorite(ctx context.Context, deviceID, vehicleID, vehicleJSON string, now time.Time) error {
	_, err := s.deviceFavorites().UpdateOne(ctx,
		bson.M{"deviceId": deviceID, "vehicleId": vehicleID},
		bson.M{"$set": bson.M{
			"vehicleJson": vehicleJSON,
			"createdAt":   now,
		}},
		options.Update().SetUpsert(true),
	)
	return err
}

// RemoveDeviceFavorite reports whether a saved car was actually removed.
func (s *Store) RemoveDeviceFavorite(ctx context.Context, deviceID, vehicleID string) (bool, error) {
	res, err := s.deviceFavorites().DeleteOne(ctx, bson.M{"deviceId": deviceID, "vehicleId": vehicleID})
	if err != nil {
		return false, err
	}
	return res.DeletedCount > 0, nil
}
