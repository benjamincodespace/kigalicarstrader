package repositories

import (
	"context"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo/options"

	"github.com/kigalicarstrader/backend/internal/models"
)

func (s *Store) CreateSavedSearch(ctx context.Context, search *models.SavedSearch) error {
	search.CreatedAt = time.Now().UTC()
	res, err := s.savedSearches().InsertOne(ctx, search)
	if err != nil {
		return err
	}
	search.ID = res.InsertedID.(primitive.ObjectID)
	return nil
}

func (s *Store) ListSavedSearches(ctx context.Context, userID primitive.ObjectID) ([]models.SavedSearch, error) {
	cur, err := s.savedSearches().Find(ctx, bson.M{"userId": userID}, options.Find().SetSort(bson.D{{Key: "createdAt", Value: -1}}))
	if err != nil {
		return nil, err
	}
	defer cur.Close(ctx)
	out := make([]models.SavedSearch, 0, 20)
	return out, cur.All(ctx, &out)
}

func (s *Store) CountSavedSearches(ctx context.Context, userID primitive.ObjectID) (int64, error) {
	return s.savedSearches().CountDocuments(ctx, bson.M{"userId": userID})
}

func (s *Store) DeleteSavedSearch(ctx context.Context, id, userID primitive.ObjectID) (bool, error) {
	res, err := s.savedSearches().DeleteOne(ctx, bson.M{"_id": id, "userId": userID})
	if err != nil {
		return false, err
	}
	return res.DeletedCount > 0, nil
}

func (s *Store) AllSavedSearches(ctx context.Context) ([]models.SavedSearch, error) {
	cur, err := s.savedSearches().Find(ctx, bson.M{}, options.Find().SetLimit(5000))
	if err != nil {
		return nil, err
	}
	defer cur.Close(ctx)
	out := make([]models.SavedSearch, 0, 20)
	return out, cur.All(ctx, &out)
}
