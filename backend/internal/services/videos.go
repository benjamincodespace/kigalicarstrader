package services

import (
	"context"
	"net/url"
	"strings"

	"go.mongodb.org/mongo-driver/bson/primitive"

	"github.com/kigalicarstrader/backend/internal/models"
)

// platformLabels name the hosts the marketplace accepts a pasted link from.
var platformLabels = map[string]string{
	"youtube":   "YouTube video",
	"tiktok":    "TikTok video",
	"instagram": "Instagram video",
	"facebook":  "Facebook video",
	"x":         "X video",
	"vimeo":     "Vimeo video",
}

// ListVideos returns the admin's saved video links.
func (s *Service) ListVideos(ctx context.Context) ([]models.Video, error) {
	return s.Store.ListVideos(ctx)
}

// CreateVideo keeps only the link: nothing is downloaded or re-hosted, so the
// video stays on YouTube, TikTok, Instagram and so on.
func (s *Service) CreateVideo(ctx context.Context, title, rawURL string, adminID primitive.ObjectID) (*models.Video, error) {
	link, platform, err := cleanVideoLink(rawURL)
	if err != nil {
		return nil, err
	}
	title = strings.TrimSpace(title)
	if len([]rune(title)) > 120 {
		return nil, ErrInvalid
	}
	if title == "" {
		title = platformLabels[platform]
	}
	video := &models.Video{Title: title, URL: link, Platform: platform, AddedBy: adminID}
	return s.Store.CreateVideo(ctx, video)
}

// DeleteVideo removes one saved link.
func (s *Service) DeleteVideo(ctx context.Context, id primitive.ObjectID) error {
	deleted, err := s.Store.DeleteVideo(ctx, id)
	if err != nil {
		return err
	}
	if !deleted {
		return ErrNotFound
	}
	return nil
}

// cleanVideoLink accepts a bare or full link on a known video host and names
// the platform so the admin list can label and embed it.
func cleanVideoLink(raw string) (string, string, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" || len(raw) > 500 {
		return "", "", ErrInvalid
	}
	if !strings.Contains(raw, "://") {
		raw = "https://" + raw
	}
	parsed, err := url.Parse(raw)
	if err != nil || parsed.Host == "" || (parsed.Scheme != "https" && parsed.Scheme != "http") {
		return "", "", ErrInvalid
	}
	host := strings.TrimPrefix(strings.ToLower(parsed.Hostname()), "www.")
	switch {
	case host == "youtu.be" || host == "youtube.com" || host == "m.youtube.com" || host == "music.youtube.com":
		return parsed.String(), "youtube", nil
	case host == "tiktok.com" || host == "vm.tiktok.com" || strings.HasSuffix(host, ".tiktok.com"):
		return parsed.String(), "tiktok", nil
	case host == "instagram.com" || strings.HasSuffix(host, ".instagram.com"):
		return parsed.String(), "instagram", nil
	case host == "facebook.com" || host == "fb.com" || host == "fb.watch" || strings.HasSuffix(host, ".facebook.com"):
		return parsed.String(), "facebook", nil
	case host == "x.com" || host == "twitter.com" || strings.HasSuffix(host, ".twitter.com"):
		return parsed.String(), "x", nil
	case host == "vimeo.com" || host == "player.vimeo.com":
		return parsed.String(), "vimeo", nil
	}
	return "", "", ErrInvalid
}
