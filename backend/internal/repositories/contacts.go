package repositories

import (
	"context"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo/options"

	"github.com/kigalicarstrader/backend/internal/models"
)

// ContactStats counts every call, WhatsApp tap and app-install tap recorded on
// the site.
type ContactStats struct {
	Total         int64 `json:"total"`
	Calls         int64 `json:"calls"`
	Whatsapp      int64 `json:"whatsapp"`
	CallsToday    int64 `json:"callsToday"`
	WhatsappToday int64 `json:"whatsappToday"`
	Installs      int64 `json:"installs"`
	InstallsToday int64 `json:"installsToday"`
}

// SiteContactEvents returns the newest taps, newest first.
func (s *Store) SiteContactEvents(ctx context.Context, limit int64) ([]models.ContactEvent, error) {
	opts := options.Find().
		SetSort(bson.D{{Key: "createdAt", Value: -1}}).
		SetLimit(limit)
	cur, err := s.contacts().Find(ctx, bson.M{}, opts)
	if err != nil {
		return nil, err
	}
	defer cur.Close(ctx)
	events := make([]models.ContactEvent, 0, limit)
	if err := cur.All(ctx, &events); err != nil {
		return nil, err
	}
	return events, nil
}

// ContactStats totals the taps per channel and per current day in one pass.
func (s *Store) ContactStats(ctx context.Context) (ContactStats, error) {
	var stats ContactStats
	startOfDay := time.Now().UTC().Truncate(24 * time.Hour)
	pipeline := bson.A{
		bson.M{"$group": bson.M{
			"_id":   "$channel",
			"total": bson.M{"$sum": 1},
			"today": bson.M{"$sum": bson.M{"$cond": bson.A{
				bson.M{"$gte": bson.A{"$createdAt", startOfDay}}, 1, 0,
			}}},
		}},
	}
	cur, err := s.contacts().Aggregate(ctx, pipeline)
	if err != nil {
		return stats, err
	}
	defer cur.Close(ctx)
	var rows []struct {
		Channel string `bson:"_id"`
		Total   int64  `bson:"total"`
		Today   int64  `bson:"today"`
	}
	if err := cur.All(ctx, &rows); err != nil {
		return stats, err
	}
	for _, row := range rows {
		stats.Total += row.Total
		switch row.Channel {
		case "call":
			stats.Calls += row.Total
			stats.CallsToday += row.Today
		case "whatsapp":
			stats.Whatsapp += row.Total
			stats.WhatsappToday += row.Today
		case "install":
			stats.Installs += row.Total
			stats.InstallsToday += row.Today
		}
	}
	return stats, nil
}
