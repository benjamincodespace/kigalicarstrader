package repositories

import (
	"context"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"

	"github.com/kigalicarstrader/backend/internal/models"
)

// siteSettingsID is the fixed _id of the single settings document.
const siteSettingsID = "site"

func (s *Store) settings() *mongo.Collection { return s.DB.Collection("settings") }

// SiteSettings reads the settings document, or mongo.ErrNoDocuments when the
// administrator has not saved anything yet.
func (s *Store) SiteSettings(ctx context.Context) (*models.SiteSettings, error) {
	var out models.SiteSettings
	if err := s.settings().FindOne(ctx, bson.M{"_id": siteSettingsID}).Decode(&out); err != nil {
		return nil, err
	}
	return &out, nil
}

// SaveSiteSettings upserts the settings document so the site always has exactly
// one, no matter who saves first.
func (s *Store) SaveSiteSettings(ctx context.Context, in models.SiteSettings) (*models.SiteSettings, error) {
	doc := bson.M{
		"contacts":   in.Contacts,
		"whatsapp":   in.WhatsApp,
		"socials":    in.Socials,
		"storyMusic": in.StoryMusic,
		"updatedAt":  time.Now().UTC(),
	}
	opts := options.FindOneAndUpdate().SetUpsert(true).SetReturnDocument(options.After)
	var out models.SiteSettings
	if err := s.settings().FindOneAndUpdate(ctx, bson.M{"_id": siteSettingsID}, bson.M{"$set": doc}, opts).Decode(&out); err != nil {
		return nil, err
	}
	out.ID = siteSettingsID
	return &out, nil
}
