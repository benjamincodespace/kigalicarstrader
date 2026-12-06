package repositories

import (
	"context"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo/options"

	"github.com/kigalicarstrader/backend/internal/models"
)

type OverviewStats struct {
	TotalViews     int64   `bson:"totalViews" json:"totalViews"`
	Vehicles       int64   `bson:"vehicles" json:"vehicles"`
	ActiveVehicles int64   `bson:"activeVehicles" json:"activeVehicles"`
	CarsSold       int64   `bson:"carsSold" json:"carsSold"`
	Favorites      int64   `bson:"favorites" json:"favorites"`
	Comments       int64   `bson:"comments" json:"comments"`
	Contacts       int64   `bson:"contacts" json:"contacts"`
	SuccessRate    float64 `bson:"successRate" json:"successRate"`
}

type TrendPoint struct {
	Date  string `bson:"date" json:"date"`
	Count int64  `bson:"count" json:"count"`
}

type TopVehicle struct {
	ID    primitive.ObjectID `bson:"_id" json:"id"`
	Make  string             `bson:"make" json:"make"`
	Model string             `bson:"model" json:"model"`
	Year  int                `bson:"year" json:"year"`
	Views int                `bson:"views" json:"views"`
	Image string             `bson:"image" json:"image"`
	Price int64              `bson:"priceRwf" json:"priceRwf"`
}

// SellerOverview aggregates the seller dashboard cards and the 30-day views
// trend in a small number of pipelines.
func (s *Store) SellerOverview(ctx context.Context, sellerID primitive.ObjectID, days int) (OverviewStats, []TrendPoint, *TopVehicle, error) {
	var stats OverviewStats
	pipeline := bson.A{
		bson.M{"$match": bson.M{"sellerId": sellerID}},
		bson.M{"$group": bson.M{
			"_id":       nil,
			"vehicles":  bson.M{"$sum": 1},
			"active":    bson.M{"$sum": bson.M{"$cond": bson.A{bson.M{"$eq": bson.A{"$status", models.StatusActive}}, 1, 0}}},
			"sold":      bson.M{"$sum": bson.M{"$cond": bson.A{bson.M{"$eq": bson.A{"$status", models.StatusSold}}, 1, 0}}},
			"views":     bson.M{"$sum": "$views"},
			"favorites": bson.M{"$sum": "$favoritesCount"},
			"comments":  bson.M{"$sum": "$commentsCount"},
		}},
	}
	cur, err := s.vehicles().Aggregate(ctx, pipeline)
	if err != nil {
		return stats, nil, nil, err
	}
	var rows []struct {
		Vehicles  int64 `bson:"vehicles"`
		Active    int64 `bson:"active"`
		Sold      int64 `bson:"sold"`
		Views     int64 `bson:"views"`
		Favorites int64 `bson:"favorites"`
		Comments  int64 `bson:"comments"`
	}
	if err := cur.All(ctx, &rows); err != nil {
		cur.Close(ctx)
		return stats, nil, nil, err
	}
	cur.Close(ctx)

	if len(rows) > 0 {
		stats.Vehicles = rows[0].Vehicles
		stats.ActiveVehicles = rows[0].Active
		stats.CarsSold = rows[0].Sold
		stats.TotalViews = rows[0].Views
		stats.Favorites = rows[0].Favorites
		stats.Comments = rows[0].Comments
	}
	if stats.Vehicles > 0 {
		stats.SuccessRate = float64(stats.CarsSold) / float64(stats.Vehicles) * 100
	}

	// Contact counts and the views trend used to $lookup every view and contact
	// document in the database and only then filter by seller, which walks whole
	// collections on every dashboard load. Reading the seller's own listing ids
	// first (one indexed query) lets both counts use the vehicleId index, so the
	// work is proportional to this seller's cars instead of the whole site.
	idCur, err := s.vehicles().Find(ctx, bson.M{"sellerId": sellerID}, options.Find().SetProjection(bson.M{"_id": 1}))
	if err != nil {
		return stats, nil, nil, err
	}
	var owned []struct {
		ID primitive.ObjectID `bson:"_id"`
	}
	if err := idCur.All(ctx, &owned); err != nil {
		idCur.Close(ctx)
		return stats, nil, nil, err
	}
	idCur.Close(ctx)
	ids := make([]primitive.ObjectID, 0, len(owned))
	for _, row := range owned {
		ids = append(ids, row.ID)
	}

	if n, err := s.contacts().CountDocuments(ctx, bson.M{"vehicleId": bson.M{"$in": ids}}); err == nil {
		stats.Contacts = n
	}

	trend := make([]TrendPoint, 0, 16)
	if len(ids) > 0 {
		since := time.Now().UTC().AddDate(0, 0, -days)
		trendPipeline := bson.A{
			bson.M{"$match": bson.M{"vehicleId": bson.M{"$in": ids}, "createdAt": bson.M{"$gte": since}}},
			bson.M{"$group": bson.M{
				"_id":   bson.M{"$dateToString": bson.M{"format": "%Y-%m-%d", "date": "$createdAt"}},
				"count": bson.M{"$sum": 1},
			}},
			bson.M{"$sort": bson.M{"_id": 1}},
		}
		tCur, err := s.views().Aggregate(ctx, trendPipeline)
		if err != nil {
			return stats, nil, nil, err
		}
		if err := tCur.All(ctx, &trend); err != nil {
			tCur.Close(ctx)
			return stats, nil, nil, err
		}
		tCur.Close(ctx)
	}
	topOpts := options.Find().SetSort(bson.M{"views": -1}).SetLimit(1)
	topCur, err := s.vehicles().Find(ctx, bson.M{"sellerId": sellerID}, topOpts)
	if err != nil {
		return stats, trend, nil, err
	}
	var topDocs []models.Vehicle
	if err := topCur.All(ctx, &topDocs); err != nil {
		topCur.Close(ctx)
		return stats, trend, nil, err
	}
	topCur.Close(ctx)
	var top *TopVehicle
	if len(topDocs) > 0 {
		img := ""
		if len(topDocs[0].Images) > 0 {
			img = topDocs[0].Images[0].URL
		}
		top = &TopVehicle{
			ID: topDocs[0].ID, Make: topDocs[0].Make, Model: topDocs[0].Model,
			Year: topDocs[0].Year, Views: topDocs[0].Views, Image: img, Price: topDocs[0].PriceRwf,
		}
	}
	return stats, trend, top, nil
}

// VehicleAnalytics returns the per-listing metrics shown on the detail page.
func (s *Store) VehicleAnalytics(ctx context.Context, vehicleID primitive.ObjectID, days int) (OverviewStats, []TrendPoint, error) {
	var stats OverviewStats
	stats.Vehicles = 1
	if v, err := s.VehicleByID(ctx, vehicleID); err == nil {
		stats.TotalViews = int64(v.Views)
		stats.Favorites = int64(v.FavoritesCount)
		stats.Comments = int64(v.CommentsCount)
	}

	contactPipeline := bson.A{
		bson.M{"$match": bson.M{"vehicleId": vehicleID}},
		bson.M{"$count": "n"},
	}
	cCur, err := s.contacts().Aggregate(ctx, contactPipeline)
	if err == nil {
		var rows []struct {
			N int64 `bson:"n"`
		}
		_ = cCur.All(ctx, &rows)
		cCur.Close(ctx)
		if len(rows) > 0 {
			stats.Contacts = rows[0].N
		}
	}

	since := time.Now().UTC().AddDate(0, 0, -days)
	pipeline := bson.A{
		bson.M{"$match": bson.M{"vehicleId": vehicleID, "createdAt": bson.M{"$gte": since}}},
		bson.M{"$group": bson.M{
			"_id":   bson.M{"$dateToString": bson.M{"format": "%Y-%m-%d", "date": "$createdAt"}},
			"count": bson.M{"$sum": 1},
		}},
		bson.M{"$sort": bson.M{"_id": 1}},
	}
	cur, err := s.views().Aggregate(ctx, pipeline)
	if err != nil {
		return stats, nil, err
	}
	defer cur.Close(ctx)
	trend := make([]TrendPoint, 0, 16)
	if err := cur.All(ctx, &trend); err != nil {
		return stats, nil, err
	}
	return stats, trend, nil
}

func (s *Store) CountFavorites(ctx context.Context) (int64, error) {
	return s.favorites().CountDocuments(ctx, bson.M{})
}

func (s *Store) CountReports(ctx context.Context) (int64, error) {
	return s.reports().CountDocuments(ctx, bson.M{})
}
