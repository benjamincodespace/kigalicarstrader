package repositories

import (
	"context"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"

	"github.com/kigalicarstrader/backend/internal/models"
)

func (s *Store) CreateUser(ctx context.Context, u *models.User) error {
	now := time.Now().UTC()
	u.CreatedAt = now
	u.UpdatedAt = now
	if u.Role == "" {
		u.Role = models.RoleUser
	}
	if !u.NotificationPrefsConfigured {
		u.NotificationPrefs = models.DefaultNotificationPreferences()
		u.NotificationPrefsConfigured = true
	}
	res, err := s.users().InsertOne(ctx, u)
	if err != nil {
		return err
	}
	u.ID = res.InsertedID.(primitive.ObjectID)
	return nil
}

func (s *Store) UserByID(ctx context.Context, id primitive.ObjectID) (*models.User, error) {
	var u models.User
	if err := s.users().FindOne(ctx, bson.M{"_id": id}).Decode(&u); err != nil {
		return nil, err
	}
	return &u, nil
}

func (s *Store) UserByPhone(ctx context.Context, phone string) (*models.User, error) {
	var u models.User
	if err := s.users().FindOne(ctx, bson.M{"phone": phone}).Decode(&u); err != nil {
		return nil, err
	}
	return &u, nil
}

func (s *Store) UserByResetHash(ctx context.Context, hash string) (*models.User, error) {
	var u models.User
	err := s.users().FindOne(ctx, bson.M{
		"resetTokenHash": hash,
		"resetExpires":   bson.M{"$gt": time.Now().UTC()},
	}).Decode(&u)
	if err != nil {
		return nil, err
	}
	return &u, nil
}

func (s *Store) UpdateUser(ctx context.Context, id primitive.ObjectID, update bson.M) (*models.User, error) {
	update["updatedAt"] = time.Now().UTC()
	opts := options.FindOneAndUpdate().SetReturnDocument(options.After)
	var u models.User
	err := s.users().FindOneAndUpdate(ctx, bson.M{"_id": id}, bson.M{"$set": update}, opts).Decode(&u)
	if err != nil {
		return nil, err
	}
	return &u, nil
}

func (s *Store) SetPasswordReset(ctx context.Context, id primitive.ObjectID, hash string, expires time.Time) error {
	_, err := s.users().UpdateOne(ctx, bson.M{"_id": id}, bson.M{"$set": bson.M{
		"resetTokenHash": hash,
		"resetExpires":   expires,
		"updatedAt":      time.Now().UTC(),
	}})
	return err
}

func (s *Store) ListUsers(ctx context.Context, page, pageSize int, q string) ([]models.User, int64, error) {
	filter := bson.M{}
	if q != "" {
		filter["$or"] = bson.A{
			bson.M{"name": bson.M{"$regex": primitive.Regex{Pattern: q, Options: "i"}}},
			bson.M{"phone": bson.M{"$regex": primitive.Regex{Pattern: q, Options: "i"}}},
		}
	}
	total, err := s.users().CountDocuments(ctx, filter)
	if err != nil {
		return nil, 0, err
	}
	opts := paginate(page, pageSize).SetSort(bson.M{"createdAt": -1})
	cur, err := s.users().Find(ctx, filter, opts)
	if err != nil {
		return nil, 0, err
	}
	defer cur.Close(ctx)
	// Empty pages serialise as [] (never null) so the admin list can map them.
	out := make([]models.User, 0, pageSize)
	if err := cur.All(ctx, &out); err != nil {
		return nil, 0, err
	}
	return out, total, nil
}

func (s *Store) CountUsers(ctx context.Context) (int64, error) {
	return s.users().CountDocuments(ctx, bson.M{})
}

// ListChatUsers returns the public directory used to start a conversation.
// Only display-safe fields are projected; phone numbers are never exposed.
func (s *Store) ListChatUsers(ctx context.Context, excludeID primitive.ObjectID, q string, page, pageSize int) ([]ChatUser, int64, error) {
	filter := bson.M{}
	if !excludeID.IsZero() {
		filter["_id"] = bson.M{"$ne": excludeID}
	}
	if q != "" {
		filter["name"] = bson.M{"$regex": primitive.Regex{Pattern: q, Options: "i"}}
	}
	total, err := s.users().CountDocuments(ctx, filter)
	if err != nil {
		return nil, 0, err
	}
	opts := paginate(page, pageSize).
		SetSort(bson.M{"createdAt": -1}).
		SetProjection(bson.M{"name": 1, "avatarUrl": 1, "verified": 1})
	cur, err := s.users().Find(ctx, filter, opts)
	if err != nil {
		return nil, 0, err
	}
	defer cur.Close(ctx)
	out := make([]ChatUser, 0, pageSize)
	if err := cur.All(ctx, &out); err != nil {
		return nil, 0, err
	}
	return out, total, nil
}

// IsDuplicateKey reports whether an error is a unique-index violation.
func IsDuplicateKey(err error) bool {
	return mongo.IsDuplicateKeyError(err)
}
