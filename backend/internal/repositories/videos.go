package repositories

import (
	"context"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo/options"

	"github.com/kigalicarstrader/backend/internal/models"
)

// ListVideos returns the saved video links, newest first.
func (s *Store) ListVideos(ctx context.Context) ([]models.Video, error) {
	opts := options.Find().
		SetSort(bson.D{{Key: "createdAt", Value: -1}}).
		SetLimit(200)
	cur, err := s.videos().Find(ctx, bson.M{}, opts)
	if err != nil {
		return nil, err
	}
	defer cur.Close(ctx)
	videos := make([]models.Video, 0, 16)
	if err := cur.All(ctx, &videos); err != nil {
		return nil, err
	}
	return videos, nil
}

// CreateVideo inserts one link and returns the stored document.
func (s *Store) CreateVideo(ctx context.Context, in *models.Video) (*models.Video, error) {
	in.ID = primitive.NewObjectID()
	in.CreatedAt = time.Now().UTC()
	if _, err := s.videos().InsertOne(ctx, in); err != nil {
		return nil, err
	}
	return in, nil
}

// DeleteVideo removes one link, reporting false when it was already gone.
func (s *Store) DeleteVideo(ctx context.Context, id primitive.ObjectID) (bool, error) {
	res, err := s.videos().DeleteOne(ctx, bson.M{"_id": id})
	if err != nil {
		return false, err
	}
	return res.DeletedCount > 0, nil
}
