package services

import (
	"context"
	"net/url"
	"strings"

	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"

	"github.com/kigalicarstrader/backend/internal/models"
)

// announcementTextLimit matches the admin form: a post is an update, not an
// article, and the card is designed to be read at a glance.
const announcementTextLimit = 2000

// ListAnnouncements returns the admin's posts for the public feed.
func (s *Service) ListAnnouncements(ctx context.Context) ([]models.Announcement, error) {
	return s.Store.ListAnnouncements(ctx)
}

// CreateAnnouncement publishes one post. The text is required; the photo is
// optional, and when present it must be an address the site itself served.
func (s *Service) CreateAnnouncement(
	ctx context.Context,
	text, imageURL, imagePublicID string,
	adminID primitive.ObjectID,
) (*models.Announcement, error) {
	text = strings.TrimSpace(text)
	if text == "" || len([]rune(text)) > announcementTextLimit {
		return nil, ErrInvalid
	}

	imageURL = strings.TrimSpace(imageURL)
	imagePublicID = strings.TrimSpace(imagePublicID)
	if imageURL == "" {
		// No photo: drop the key so nothing can point at a stray object.
		imagePublicID = ""
	} else if !strings.HasPrefix(imageURL, "/api/v1/media/") {
		// The uploaded photo is served by this API at a relative path. Anything
		// else (a foreign host, a bare key) is refused.
		if parsed, err := url.Parse(imageURL); err != nil || parsed.Host == "" ||
			(parsed.Scheme != "https" && parsed.Scheme != "http") {
			return nil, ErrInvalid
		}
	}

	announcement := &models.Announcement{
		Text:          text,
		ImageURL:      imageURL,
		ImagePublicID: imagePublicID,
		AuthorName:    "Kigali Car's Trade",
	}
	// The card shows who wrote it; a missing account must not block the post.
	if admin, err := s.Store.UserByID(ctx, adminID); err == nil && admin != nil {
		if name := strings.TrimSpace(admin.Name); name != "" {
			announcement.AuthorName = name
		}
		announcement.AuthorAvatarURL = admin.AvatarURL
	}
	return s.Store.CreateAnnouncement(ctx, announcement)
}

// DeleteAnnouncement removes a post and its photo.
func (s *Service) DeleteAnnouncement(ctx context.Context, id primitive.ObjectID) error {
	deleted, err := s.Store.DeleteAnnouncement(ctx, id)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return ErrNotFound
		}
		return err
	}
	// Off the request path: the post is already gone from the feed.
	s.enqueueUploadDelete(deleted.ImagePublicID, "announcement")
	return nil
}
