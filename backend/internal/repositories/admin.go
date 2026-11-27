package repositories

import (
	"context"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"

	"github.com/kigalicarstrader/backend/internal/models"
)

func (s *Store) LogAdminAction(ctx context.Context, a *models.AdminAction) error {
	a.CreatedAt = time.Now().UTC()
	res, err := s.adminActions().InsertOne(ctx, a)
	if err != nil {
		return err
	}
	a.ID = res.InsertedID.(primitive.ObjectID)
	return nil
}

type AdminDashboard struct {
	Users       int64 `json:"users"`
	Vehicles    int64 `json:"vehicles"`
	Active      int64 `json:"activeVehicles"`
	Sold        int64 `json:"soldVehicles"`
	Messages    int64 `json:"messages"`
	Favorites   int64 `json:"favorites"`
	Reports     int64 `json:"reports"`
	PendingCars int64 `json:"pendingVehicles"`
}

func (s *Store) AdminDashboard(ctx context.Context) (AdminDashboard, error) {
	var d AdminDashboard
	var err error
	if d.Users, err = s.CountUsers(ctx); err != nil {
		return d, err
	}
	if d.Vehicles, err = s.CountVehicles(ctx, nil); err != nil {
		return d, err
	}
	if d.Active, err = s.CountVehicles(ctx, bson.M{"status": models.StatusActive}); err != nil {
		return d, err
	}
	if d.Sold, err = s.CountVehicles(ctx, bson.M{"status": models.StatusSold}); err != nil {
		return d, err
	}
	if d.PendingCars, err = s.CountVehicles(ctx, bson.M{"status": models.StatusPending}); err != nil {
		return d, err
	}
	if d.Messages, err = s.CountMessages(ctx); err != nil {
		return d, err
	}
	if d.Favorites, err = s.CountFavorites(ctx); err != nil {
		return d, err
	}
	if d.Reports, err = s.CountReports(ctx); err != nil {
		return d, err
	}
	return d, nil
}
