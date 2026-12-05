package services

import (
	"context"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"

	"go.mongodb.org/mongo-driver/bson/primitive"

	"github.com/kigalicarstrader/backend/internal/models"
)

// platformLabels names the one host the marketplace accepts videos from.
var platformLabels = map[string]string{
	"instagram": "Instagram video",
}

var instagramIDPattern = regexp.MustCompile(`/(?:p|reel|tv)/([\w-]{5,})`)

// resolvedLinks remembers what a share link pointed at, so the public feed does
// not follow the same redirect on every visit.
var resolvedLinks sync.Map

// ListVideos returns the admin's saved video links. Share links saved before
// they were resolved are followed once and stored in their playable form.
func (s *Service) ListVideos(ctx context.Context) ([]models.Video, error) {
	videos, err := s.Store.ListVideos(ctx)
	if err != nil {
		return nil, err
	}
	for i := range videos {
		if videoPlayable(videos[i].Platform, videos[i].URL) {
			continue
		}
		link, platform, ok := resolveVideoLink(videos[i].URL)
		if !ok || (link == videos[i].URL && platform == videos[i].Platform) {
			continue
		}
		if _, err := s.Store.SetVideoLink(ctx, videos[i].ID, link, platform); err != nil {
			continue
		}
		videos[i].URL, videos[i].Platform = link, platform
	}
	return videos, nil
}

// CreateVideo keeps only the link: nothing is downloaded or re-hosted, so the
// video stays on YouTube, TikTok, Instagram and so on. An optional playback URL
// points at a direct video file the browser can play and auto-advance from.
func (s *Service) CreateVideo(ctx context.Context, title, rawURL, playbackURL string, adminID primitive.ObjectID) (*models.Video, error) {
	link, platform, err := cleanVideoLink(rawURL)
	if err != nil {
		return nil, err
	}
	// A share link (vm.tiktok.com/…, instagram.com/share/…) has to be followed
	// to the real post before the platform will play it inside a page.
	if !videoPlayable(platform, link) {
		if resolved, resolvedPlatform, ok := resolveVideoLink(link); ok {
			link, platform = resolved, resolvedPlatform
		}
	}
	title = strings.TrimSpace(title)
	if len([]rune(title)) > 120 {
		return nil, ErrInvalid
	}
	if title == "" {
		title = platformLabels[platform]
	}
	// The playback URL is optional. When present it must be a real http(s) link
	// to a video file; nothing is downloaded, only the link is stored.
	playbackURL = strings.TrimSpace(playbackURL)
	if playbackURL != "" {
		if !strings.Contains(playbackURL, "://") {
			playbackURL = "https://" + playbackURL
		}
		parsed, err := url.Parse(playbackURL)
		if err != nil || parsed.Host == "" || (parsed.Scheme != "https" && parsed.Scheme != "http") {
			return nil, ErrInvalid
		}
		playbackURL = parsed.String()
	}
	video := &models.Video{Title: title, URL: link, PlaybackURL: playbackURL, Platform: platform, AddedBy: adminID}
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
	link, platform, ok := detectPlatform(parsed)
	if !ok || platform != "instagram" {
		// Only Instagram links are kept: no YouTube, TikTok or Facebook links.
		return "", "", ErrInvalid
	}
	return link, platform, nil
}

// detectPlatform maps a parsed URL to the marketplace's platform name.
func detectPlatform(parsed *url.URL) (string, string, bool) {
	host := strings.TrimPrefix(strings.ToLower(parsed.Hostname()), "www.")
	switch {
	case host == "youtu.be" || host == "youtube.com" || host == "m.youtube.com" || host == "music.youtube.com":
		return parsed.String(), "youtube", true
	case host == "tiktok.com" || host == "vm.tiktok.com" || host == "vt.tiktok.com" || strings.HasSuffix(host, ".tiktok.com"):
		return parsed.String(), "tiktok", true
	case host == "instagram.com" || strings.HasSuffix(host, ".instagram.com"):
		return parsed.String(), "instagram", true
	case host == "facebook.com" || host == "fb.com" || host == "fb.watch" || strings.HasSuffix(host, ".facebook.com"):
		return parsed.String(), "facebook", true
	case host == "x.com" || host == "twitter.com" || strings.HasSuffix(host, ".twitter.com"):
		return parsed.String(), "x", true
	case host == "vimeo.com" || host == "player.vimeo.com":
		return parsed.String(), "vimeo", true
	}
	return "", "", false
}

// videoPlayable reports whether the link carries the post id Instagram needs to
// play the reel inside an embedded player.
func videoPlayable(platform, raw string) bool {
	parsed, err := url.Parse(raw)
	if err != nil {
		return false
	}
	if platform != "instagram" {
		return false
	}
	return instagramIDPattern.MatchString(parsed.Path)
}

// resolveVideoLink follows a share link to the post it points at. It is
// deliberately best-effort: an unreachable platform leaves the link untouched.
func resolveVideoLink(raw string) (string, string, bool) {
	if cached, ok := resolvedLinks.Load(raw); ok {
		resolved := cached.(resolvedVideo)
		return resolved.link, resolved.platform, resolved.ok
	}
	resolved := resolvedVideo{}
	if link, platform, ok := followVideoRedirect(raw); ok {
		resolved = resolvedVideo{link: link, platform: platform, ok: true}
	}
	resolvedLinks.Store(raw, resolved)
	return resolved.link, resolved.platform, resolved.ok
}

type resolvedVideo struct {
	link     string
	platform string
	ok       bool
}

func followVideoRedirect(raw string) (string, string, bool) {
	client := &http.Client{
		Timeout: 5 * time.Second,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= 6 {
				return http.ErrUseLastResponse
			}
			return nil
		},
	}
	req, err := http.NewRequest(http.MethodGet, raw, nil)
	if err != nil {
		return "", "", false
	}
	// Some platforms answer a bare client with a challenge page.
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36")
	req.Header.Set("Accept-Language", "en-US,en;q=0.9")
	resp, err := client.Do(req)
	if err != nil {
		return "", "", false
	}
	defer resp.Body.Close()
	// Only the address matters, so the body is read a little and dropped.
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 1<<14))
	if resp.Request == nil || resp.Request.URL == nil {
		return "", "", false
	}
	link, platform, ok := detectPlatform(resp.Request.URL)
	if !ok {
		return "", "", false
	}
	return link, platform, true
}
