package repositories

import (
	"context"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo/options"

	"github.com/kigalicarstrader/backend/internal/models"
)

// DislikedVehicle is one row of the "Not interested" list: the car plus the
// reason the buyer gave for hiding it.
type DislikedVehicle struct {
	Vehicle   models.Vehicle `json:"vehicle" bson:"vehicle"`
	Reason    string         `json:"reason" bson:"reason"`
	CreatedAt time.Time      `json:"createdAt" bson:"createdAt"`
}

// AddDislike stores the reason. A second reason for the same car replaces the
// first one, so the row stays unique per buyer and car.
func (s *Store) AddDislike(ctx context.Context, userID, vehicleID primitive.ObjectID, reason string) (bool, error) {
	now := time.Now().UTC()
	res, err := s.dislikes().UpdateOne(ctx,
		bson.M{"userId": userID, "vehicleId": vehicleID},
		bson.M{
			"$set":         bson.M{"reason": reason, "updatedAt": now},
			"$setOnInsert": bson.M{"createdAt": now},
		},
		options.Update().SetUpsert(true),
	)
	if err != nil {
		return false, err
	}
	return res.UpsertedCount > 0, nil
}

func (s *Store) RemoveDislike(ctx context.Context, userID, vehicleID primitive.ObjectID) (bool, error) {
	res, err := s.dislikes().DeleteOne(ctx, bson.M{"userId": userID, "vehicleId": vehicleID})
	if err != nil {
		return false, err
	}
	return res.DeletedCount > 0, nil
}

// DislikedVehicleIDs returns the cars this buyer hid, so a feed can skip them.
func (s *Store) DislikedVehicleIDs(ctx context.Context, userID primitive.ObjectID) ([]primitive.ObjectID, error) {
	cur, err := s.dislikes().Find(ctx, bson.M{"userId": userID},
		options.Find().SetProjection(bson.M{"vehicleId": 1}))
	if err != nil {
		return nil, err
	}
	defer cur.Close(ctx)
	var rows []struct {
		VehicleID primitive.ObjectID `bson:"vehicleId"`
	}
	if err := cur.All(ctx, &rows); err != nil {
		return nil, err
	}
	ids := make([]primitive.ObjectID, 0, len(rows))
	for _, r := range rows {
		ids = append(ids, r.VehicleID)
	}
	return ids, nil
}

// DislikedVehicles lists the "Not interested" cars newest first.
func (s *Store) DislikedVehicles(ctx context.Context, userID primitive.ObjectID, page, pageSize int) ([]DislikedVehicle, int64, error) {
	total, err := s.dislikes().CountDocuments(ctx, bson.M{"userId": userID})
	if err != nil {
		return nil, 0, err
	}
	pipeline := bson.A{
		bson.M{"$match": bson.M{"userId": userID}},
		bson.M{"$sort": bson.M{"createdAt": -1}},
		bson.M{"$skip": int64((page - 1) * pageSize)},
		bson.M{"$limit": int64(pageSize)},
		bson.M{"$lookup": bson.M{"from": "vehicles", "localField": "vehicleId", "foreignField": "_id", "as": "vehicle"}},
		bson.M{"$unwind": "$vehicle"},
		bson.M{"$project": bson.M{"_id": 0, "reason": 1, "createdAt": 1, "vehicle": 1}},
	}
	cur, err := s.dislikes().Aggregate(ctx, pipeline)
	if err != nil {
		return nil, 0, err
	}
	defer cur.Close(ctx)
	out := make([]DislikedVehicle, 0, pageSize)
	if err := cur.All(ctx, &out); err != nil {
		return nil, 0, err
	}
	return out, total, nil
}
