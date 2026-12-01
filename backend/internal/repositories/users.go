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
	var out []models.User
	if err := cur.All(ctx, &out); err != nil {
		return nil, 0, err
	}
	return out, total, nil
}

// ListPublicUsers feeds the member directory that lets people start a chat with
// any registered account. Admins stay out of it and the caller is skipped.
func (s *Store) ListPublicUsers(ctx context.Context, exclude primitive.ObjectID, page, pageSize int, q string) ([]models.User, int64, error) {
	filter := bson.M{"role": bson.M{"$ne": models.RoleAdmin}}
	if !exclude.IsZero() {
		filter["_id"] = bson.M{"$ne": exclude}
	}
	if q != "" {
		filter["$or"] = bson.A{
			bson.M{"name": bson.M{"$regex": primitive.Regex{Pattern: q, Options: "i"}}},
			bson.M{"location": bson.M{"$regex": primitive.Regex{Pattern: q, Options: "i"}}},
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
	var out []models.User
	if err := cur.All(ctx, &out); err != nil {
		return nil, 0, err
	}
	return out, total, nil
}

func (s *Store) CountUsers(ctx context.Context) (int64, error) {
	return s.users().CountDocuments(ctx, bson.M{})
}

// OwnsUpload reports whether a Cloudinary public id belongs to the caller: one
// of their own listing photos, or their avatar. Without this check any account
// could destroy another seller's images through /uploads.
func (s *Store) OwnsUpload(ctx context.Context, userID primitive.ObjectID, publicID string) (bool, error) {
	n, err := s.vehicles().CountDocuments(ctx, bson.M{"sellerId": userID, "images.publicId": publicID})
	if err != nil {
		return false, err
	}
	if n > 0 {
		return true, nil
	}
	n, err = s.users().CountDocuments(ctx, bson.M{"_id": userID, "avatarPublicId": publicID})
	return n > 0, err
}

// IsDuplicateKey reports whether an error is a unique-index violation.
func IsDuplicateKey(err error) bool {
	return mongo.IsDuplicateKeyError(err)
}
