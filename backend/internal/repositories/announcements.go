package repositories

import (
	"context"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo/options"

	"github.com/kigalicarstrader/backend/internal/models"
)

// ListAnnouncements returns the administrator's announcements, newest first.
func (s *Store) ListAnnouncements(ctx context.Context) ([]models.Announcement, error) {
	opts := options.Find().
		SetSort(bson.D{{Key: "createdAt", Value: -1}}).
		SetLimit(50)
	cur, err := s.announcements().Find(ctx, bson.M{}, opts)
	if err != nil {
		return nil, err
	}
	defer cur.Close(ctx)
	items := make([]models.Announcement, 0, 8)
	if err := cur.All(ctx, &items); err != nil {
		return nil, err
	}
	return items, nil
}

// CreateAnnouncement inserts one post and returns the stored document.
func (s *Store) CreateAnnouncement(ctx context.Context, in *models.Announcement) (*models.Announcement, error) {
	in.ID = primitive.NewObjectID()
	in.CreatedAt = time.Now().UTC()
	if _, err := s.announcements().InsertOne(ctx, in); err != nil {
		return nil, err
	}
	return in, nil
}

// DeleteAnnouncement removes one post and returns it, so the caller can delete
// the photo it pointed at.
func (s *Store) DeleteAnnouncement(ctx context.Context, id primitive.ObjectID) (*models.Announcement, error) {
	var out models.Announcement
	if err := s.announcements().FindOneAndDelete(ctx, bson.M{"_id": id}).Decode(&out); err != nil {
		return nil, err
	}
	return &out, nil
}
