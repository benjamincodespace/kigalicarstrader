package repositories

import (
	"context"
	"regexp"
	"strings"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"

	"github.com/kigalicarstrader/backend/internal/models"
)

// VehicleFilter is the search contract shared by the API and the repository.
type VehicleFilter struct {
	Q            string
	Make         string
	Model        string
	Condition    string
	Fuel         string
	Transmission string
	BodyType     string
	Location     string
	MinPrice     int64
	MaxPrice     int64
	Year         int
	SellerID     primitive.ObjectID
	Status       string
	Featured     bool
	Sort         string // newest | price_asc | price_desc | views
	Page         int
	PageSize     int
	// SkipCount omits the total-document count. Infinite lists only need to
	// know whether another batch exists, and skipping the count keeps the
	// first screen fast on a large collection.
	SkipCount bool
}

const (
	SortNewest    = "newest"
	SortPriceAsc  = "price_asc"
	SortPriceDesc = "price_desc"
	SortViews     = "views"
)

func (f VehicleFilter) bson() bson.M {
	filter := bson.M{}
	if f.Status != "" {
		filter["status"] = f.Status
	}
	if f.SellerID != primitive.NilObjectID {
		filter["sellerId"] = f.SellerID
	}
	if f.Condition != "" {
		filter["condition"] = f.Condition
	}
	if f.Fuel != "" {
		// The first-visit wizard lets a buyer pick more than one fuel; the
		// choices arrive comma-separated ("Electric,Hybrid") and match any of
		// them. A single value keeps the exact stored string, as before.
		choices := strings.Split(f.Fuel, ",")
		if len(choices) == 1 {
			filter["fuel"] = f.Fuel
		} else {
			any := bson.A{}
			for _, choice := range choices {
				choice = strings.TrimSpace(choice)
				if choice != "" {
					any = append(any, primitive.Regex{Pattern: "^" + regexp.QuoteMeta(choice) + "$", Options: "i"})
				}
			}
			if len(any) > 0 {
				filter["fuel"] = bson.M{"$in": any}
			}
		}
	}
	if f.Transmission != "" {
		filter["transmission"] = f.Transmission
	}
	if f.BodyType != "" {
		filter["bodyType"] = f.BodyType
	}
	if f.Location != "" {
		filter["location"] = f.Location
	}
	if f.Make != "" {
		filter["make"] = primitive.Regex{Pattern: "^" + regexp.QuoteMeta(f.Make) + "$", Options: "i"}
	}
	if f.Model != "" {
		filter["model"] = primitive.Regex{Pattern: regexp.QuoteMeta(f.Model), Options: "i"}
	}
	if f.Year > 0 {
		filter["year"] = f.Year
	}
	if f.Featured {
		filter["featured"] = true
	}
	if f.MinPrice > 0 || f.MaxPrice > 0 {
		price := bson.M{}
		if f.MinPrice > 0 {
			price["$gte"] = f.MinPrice
		}
		if f.MaxPrice > 0 {
			price["$lte"] = f.MaxPrice
		}
		filter["priceRwf"] = price
	}
	if f.Q != "" {
		rx := primitive.Regex{Pattern: regexp.QuoteMeta(f.Q), Options: "i"}
		filter["$or"] = bson.A{
			bson.M{"make": rx},
			bson.M{"model": rx},
			bson.M{"description": rx},
		}
	}
	// Active listings expire after their run; an expired car must stop being
	// browsable instead of staying live forever. Documents without an expiry
	// (created before this rule) are treated as live.
	if f.Status == models.StatusActive {
		filter["$and"] = bson.A{bson.M{"$or": bson.A{
			bson.M{"expiresAt": bson.M{"$exists": false}},
			bson.M{"expiresAt": nil},
			bson.M{"expiresAt": bson.M{"$gt": time.Now().UTC()}},
		}}}
	}
	return filter
}

func (f VehicleFilter) sort() bson.D {
	switch f.Sort {
	case SortPriceAsc:
		return bson.D{{Key: "priceRwf", Value: 1}}
	case SortPriceDesc:
		return bson.D{{Key: "priceRwf", Value: -1}}
	case SortViews:
		return bson.D{{Key: "views", Value: -1}}
	default:
		return bson.D{{Key: "featured", Value: -1}, {Key: "createdAt", Value: -1}}
	}
}

func (s *Store) CreateVehicle(ctx context.Context, v *models.Vehicle) error {
	now := time.Now().UTC()
	v.CreatedAt = now
	v.UpdatedAt = now
	if v.Status == "" {
		v.Status = models.StatusActive
	}
	res, err := s.vehicles().InsertOne(ctx, v)
	if err != nil {
		return err
	}
	v.ID = res.InsertedID.(primitive.ObjectID)
	return nil
}

func (s *Store) VehicleByID(ctx context.Context, id primitive.ObjectID) (*models.Vehicle, error) {
	var v models.Vehicle
	if err := s.vehicles().FindOne(ctx, bson.M{"_id": id}).Decode(&v); err != nil {
		return nil, err
	}
	return &v, nil
}

func (s *Store) ListVehicles(ctx context.Context, f VehicleFilter) ([]models.Vehicle, int64, error) {
	filter := f.bson()
	var total int64
	if !f.SkipCount {
		var err error
		total, err = s.vehicles().CountDocuments(ctx, filter)
		if err != nil {
			return nil, 0, err
		}
	}
	opts := paginate(f.Page, f.PageSize).SetSort(f.sort())
	cur, err := s.vehicles().Find(ctx, filter, opts)
	if err != nil {
		return nil, 0, err
	}
	defer cur.Close(ctx)
	out := make([]models.Vehicle, 0, f.PageSize)
	if err := cur.All(ctx, &out); err != nil {
		return nil, 0, err
	}
	return out, total, nil
}

func (s *Store) UpdateVehicle(ctx context.Context, id, sellerID primitive.ObjectID, update bson.M) (*models.Vehicle, error) {
	filter := bson.M{"_id": id}
	if sellerID != primitive.NilObjectID {
		filter["sellerId"] = sellerID
	}
	update["updatedAt"] = time.Now().UTC()
	opts := options.FindOneAndUpdate().SetReturnDocument(options.After)
	var v models.Vehicle
	if err := s.vehicles().FindOneAndUpdate(ctx, filter, bson.M{"$set": update}, opts).Decode(&v); err != nil {
		return nil, err
	}
	return &v, nil
}

func (s *Store) DeleteVehicle(ctx context.Context, id, sellerID primitive.ObjectID) (*models.Vehicle, error) {
	filter := bson.M{"_id": id}
	if sellerID != primitive.NilObjectID {
		filter["sellerId"] = sellerID
	}
	var v models.Vehicle
	if err := s.vehicles().FindOneAndDelete(ctx, filter).Decode(&v); err != nil {
		return nil, err
	}
	return &v, nil
}

// ExpiredVehiclesBefore returns one page of unsold listings that expired before
// cutoff, ordered by id so a caller can page through them with after (the last id
// of the previous page) even while it deletes rows. Sold cars are kept: they are
// history the seller dashboard counts.
func (s *Store) ExpiredVehiclesBefore(ctx context.Context, cutoff time.Time, after primitive.ObjectID, limit int64) ([]models.Vehicle, error) {
	if limit <= 0 {
		limit = 100
	}
	filter := bson.M{
		"status":    bson.M{"$ne": models.StatusSold},
		"expiresAt": bson.M{"$ne": nil, "$lt": cutoff},
	}
	if after != primitive.NilObjectID {
		filter["_id"] = bson.M{"$gt": after}
	}
	opts := options.Find().
		SetSort(bson.D{{Key: "_id", Value: 1}}).
		SetLimit(limit)
	cur, err := s.vehicles().Find(ctx, filter, opts)
	if err != nil {
		return nil, err
	}
	defer cur.Close(ctx)
	var out []models.Vehicle
	if err := cur.All(ctx, &out); err != nil {
		return nil, err
	}
	return out, nil
}

// DeleteVehicleDependents removes every row that points at a deleted listing.
// Without this, buyers keep favourites, comments and notifications for a
// listing that no longer exists.
func (s *Store) DeleteVehicleDependents(ctx context.Context, vehicleID primitive.ObjectID) error {
	var firstErr error
	remove := func(err error) {
		if err != nil && firstErr == nil {
			firstErr = err
		}
	}

	_, err := s.favorites().DeleteMany(ctx, bson.M{"vehicleId": vehicleID})
	remove(err)
	_, err = s.dislikes().DeleteMany(ctx, bson.M{"vehicleId": vehicleID})
	remove(err)
	_, err = s.comments().DeleteMany(ctx, bson.M{"vehicleId": vehicleID})
	remove(err)
	_, err = s.notifications().DeleteMany(ctx, bson.M{"vehicleId": vehicleID})
	remove(err)
	_, err = s.views().DeleteMany(ctx, bson.M{"vehicleId": vehicleID})
	remove(err)
	_, err = s.contacts().DeleteMany(ctx, bson.M{"vehicleId": vehicleID})
	remove(err)
	_, err = s.reports().DeleteMany(ctx, bson.M{"targetType": "vehicle", "targetId": vehicleID})
	remove(err)
	// Guest hearts keep a copy of the card; once the car is gone that copy can
	// only draw a dead listing.
	_, err = s.deviceFavorites().DeleteMany(ctx, bson.M{"vehicleId": vehicleID.Hex()})
	remove(err)
	return firstErr
}

func (s *Store) IncrementVehicleViews(ctx context.Context, id primitive.ObjectID) error {
	_, err := s.vehicles().UpdateOne(ctx, bson.M{"_id": id}, bson.M{"$inc": bson.M{"views": 1}})
	return err
}

func (s *Store) IncrementVehicleFavorite(ctx context.Context, id primitive.ObjectID, delta int) error {
	_, err := s.vehicles().UpdateOne(ctx, bson.M{"_id": id}, bson.M{"$inc": bson.M{"favoritesCount": delta}})
	return err
}

func (s *Store) IncrementVehicleComments(ctx context.Context, id primitive.ObjectID, delta int) error {
	_, err := s.vehicles().UpdateOne(ctx, bson.M{"_id": id}, bson.M{"$inc": bson.M{"commentsCount": delta}})
	return err
}

func (s *Store) SetVehicleStatus(ctx context.Context, id primitive.ObjectID, status string) (*models.Vehicle, error) {
	update := bson.M{"status": status, "updatedAt": time.Now().UTC()}
	if status == models.StatusSold {
		now := time.Now().UTC()
		update["soldAt"] = now
	}
	opts := options.FindOneAndUpdate().SetReturnDocument(options.After)
	var v models.Vehicle
	if err := s.vehicles().FindOneAndUpdate(ctx, bson.M{"_id": id}, bson.M{"$set": update}, opts).Decode(&v); err != nil {
		return nil, err
	}
	return &v, nil
}

func (s *Store) VehiclesByIDs(ctx context.Context, ids []primitive.ObjectID) ([]models.Vehicle, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	cur, err := s.vehicles().Find(ctx, bson.M{"_id": bson.M{"$in": ids}})
	if err != nil {
		return nil, err
	}
	defer cur.Close(ctx)
	out := make([]models.Vehicle, 0, len(ids))
	return out, cur.All(ctx, &out)
}

func (s *Store) FavoriteVehicleIDs(ctx context.Context, userID primitive.ObjectID, vehicleIDs []primitive.ObjectID) (map[primitive.ObjectID]bool, error) {
	out := make(map[primitive.ObjectID]bool, len(vehicleIDs))
	if len(vehicleIDs) == 0 {
		return out, nil
	}
	cur, err := s.favorites().Find(ctx, bson.M{"userId": userID, "vehicleId": bson.M{"$in": vehicleIDs}})
	if err != nil {
		return out, err
	}
	defer cur.Close(ctx)
	var rows []struct {
		VehicleID primitive.ObjectID `bson:"vehicleId"`
	}
	if err := cur.All(ctx, &rows); err != nil {
		return out, err
	}
	for _, r := range rows {
		out[r.VehicleID] = true
	}
	return out, nil
}

func (s *Store) CountVehicles(ctx context.Context, filter bson.M) (int64, error) {
	if filter == nil {
		filter = bson.M{}
	}
	return s.vehicles().CountDocuments(ctx, filter)
}

func (s *Store) VehicleOwner(ctx context.Context, id primitive.ObjectID) (primitive.ObjectID, error) {
	var doc struct {
		SellerID primitive.ObjectID `bson:"sellerId"`
	}
	if err := s.vehicles().FindOne(ctx, bson.M{"_id": id}, options.FindOne().SetProjection(bson.M{"sellerId": 1})).Decode(&doc); err != nil {
		return primitive.NilObjectID, err
	}
	return doc.SellerID, nil
}

var _ = mongo.ErrNoDocuments
