package repositories

import (
	"context"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo/options"

	"github.com/kigalicarstrader/backend/internal/models"
)

func (s *Store) CreateNotification(ctx context.Context, n *models.Notification) error {
	n.CreatedAt = time.Now().UTC()
	res, err := s.notifications().InsertOne(ctx, n)
	if err != nil {
		return err
	}
	n.ID = res.InsertedID.(primitive.ObjectID)
	return nil
}

// NotificationExists backs de-duplication: the same event must not be stored
// twice for the same recipient.
func (s *Store) NotificationExists(ctx context.Context, filter bson.M) (bool, error) {
	n, err := s.notifications().CountDocuments(ctx, filter)
	return n > 0, err
}

func (s *Store) notificationKeys(ids []primitive.ObjectID) bson.M {
	return bson.M{"_id": bson.M{"$in": ids}}
}

// ListNotifications returns one page ordered newest first, with a car preview
// attached where the event belongs to a listing.
func (s *Store) ListNotifications(ctx context.Context, userID primitive.ObjectID, page, pageSize int, unreadOnly bool) ([]models.Notification, int64, error) {
	filter := bson.M{"userId": userID}
	if unreadOnly {
		filter["read"] = false
	}
	total, err := s.notifications().CountDocuments(ctx, filter)
	if err != nil {
		return nil, 0, err
	}
	opts := paginate(page, pageSize).SetSort(bson.D{{Key: "createdAt", Value: -1}})
	cur, err := s.notifications().Find(ctx, filter, opts)
	if err != nil {
		return nil, 0, err
	}
	defer cur.Close(ctx)
	out := make([]models.Notification, 0, pageSize)
	if err := cur.All(ctx, &out); err != nil {
		return nil, 0, err
	}
	s.attachVehiclePreviews(ctx, out)
	return out, total, nil
}

func (s *Store) attachVehiclePreviews(ctx context.Context, items []models.Notification) {
	ids := make([]primitive.ObjectID, 0, len(items))
	seen := make(map[primitive.ObjectID]bool)
	for i := range items {
		if items[i].VehicleID != nil && !seen[*items[i].VehicleID] {
			seen[*items[i].VehicleID] = true
			ids = append(ids, *items[i].VehicleID)
		}
	}
	if len(ids) == 0 {
		return
	}
	cur, err := s.vehicles().Find(ctx, s.notificationKeys(ids))
	if err != nil {
		return
	}
	defer cur.Close(ctx)
	var vehicles []models.Vehicle
	if err := cur.All(ctx, &vehicles); err != nil {
		return
	}
	byID := make(map[primitive.ObjectID]models.Vehicle, len(vehicles))
	for _, v := range vehicles {
		byID[v.ID] = v
	}
	sellers := make(map[primitive.ObjectID]string)
	for i := range items {
		if items[i].VehicleID == nil {
			continue
		}
		v, ok := byID[*items[i].VehicleID]
		if !ok {
			continue
		}
		sellerName := sellers[v.SellerID]
		if sellerName == "" {
			if u, err := s.UserByID(ctx, v.SellerID); err == nil {
				sellerName = u.Name
				sellers[v.SellerID] = sellerName
			}
		}
		preview := &models.NotificationVehicle{
			ID: v.ID.Hex(), Make: v.Make, Model: v.Model, Year: v.Year, PriceRwf: v.PriceRwf, SellerName: sellerName,
		}
		if len(v.Images) > 0 {
			preview.Image = v.Images[0].URL
		}
		items[i].Vehicle = preview
	}
}

func (s *Store) MarkNotificationRead(ctx context.Context, id, userID primitive.ObjectID) error {
	now := time.Now().UTC()
	_, err := s.notifications().UpdateOne(ctx,
		bson.M{"_id": id, "userId": userID},
		bson.M{"$set": bson.M{"read": true, "readAt": now}},
	)
	return err
}

func (s *Store) MarkAllNotificationsRead(ctx context.Context, userID primitive.ObjectID) (int64, error) {
	now := time.Now().UTC()
	res, err := s.notifications().UpdateMany(ctx,
		bson.M{"userId": userID, "read": false},
		bson.M{"$set": bson.M{"read": true, "readAt": now}},
	)
	if err != nil {
		return 0, err
	}
	return res.ModifiedCount, nil
}

func (s *Store) UnreadNotificationCount(ctx context.Context, userID primitive.ObjectID) (int64, error) {
	return s.notifications().CountDocuments(ctx, bson.M{"userId": userID, "read": false})
}

func (s *Store) DeleteNotification(ctx context.Context, id, userID primitive.ObjectID) (bool, error) {
	res, err := s.notifications().DeleteOne(ctx, bson.M{"_id": id, "userId": userID})
	if err != nil {
		return false, err
	}
	return res.DeletedCount > 0, nil
}

// UsersWithNewListingAlerts returns the accounts that opted in to new-listing
// notifications, so fan-out never touches every user indiscriminately.
func (s *Store) UsersWithNewListingAlerts(ctx context.Context) ([]models.User, error) {
	// Only the ids are needed: the fan-out re-reads each recipient's row anyway,
	// and loading every full user document (password hashes included) for a
	// large audience is what makes a single new listing expensive to announce.
	opts := options.Find().SetProjection(bson.M{"_id": 1})
	cur, err := s.users().Find(ctx, bson.M{"notificationPreferences.newListings": true}, opts)
	if err != nil {
		return nil, err
	}
	defer cur.Close(ctx)
	var out []models.User
	return out, cur.All(ctx, &out)
}

func (s *Store) FavoriteUserIDs(ctx context.Context, vehicleID primitive.ObjectID) ([]primitive.ObjectID, error) {
	cur, err := s.favorites().Find(ctx, bson.M{"vehicleId": vehicleID})
	if err != nil {
		return nil, err
	}
	defer cur.Close(ctx)
	var rows []struct {
		UserID primitive.ObjectID `bson:"userId"`
	}
	if err := cur.All(ctx, &rows); err != nil {
		return nil, err
	}
	out := make([]primitive.ObjectID, 0, len(rows))
	for _, r := range rows {
		out = append(out, r.UserID)
	}
	return out, nil
}

// VehiclesExpiringBefore finds active listings inside the reminder window.
func (s *Store) VehiclesExpiringBefore(ctx context.Context, after, before time.Time) ([]models.Vehicle, error) {
	filter := bson.M{
		"status":    models.StatusActive,
		"expiresAt": bson.M{"$gt": after, "$lte": before},
	}
	cur, err := s.vehicles().Find(ctx, filter, options.Find().SetLimit(200))
	if err != nil {
		return nil, err
	}
	defer cur.Close(ctx)
	var out []models.Vehicle
	return out, cur.All(ctx, &out)
}

// BackfillNotificationPreferences gives existing accounts the default switches.
func (s *Store) BackfillNotificationPreferences(ctx context.Context, prefs models.NotificationPreferences) error {
	_, err := s.users().UpdateMany(ctx,
		bson.M{"notificationPrefsConfigured": bson.M{"$ne": true}},
		bson.M{"$set": bson.M{"notificationPreferences": prefs, "notificationPrefsConfigured": true}},
	)
	return err
}
