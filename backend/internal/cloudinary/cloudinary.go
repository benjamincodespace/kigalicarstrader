package cloudinary

import (
	"context"
	"crypto/sha1"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"time"
)

// Service signs Cloudinary uploads so the API secret never reaches the browser,
// and deletes assets when a listing is removed.
type Service struct {
	cloudName string
	apiKey    string
	apiSecret string
	client    *http.Client
}

func New(cloudName, apiKey, apiSecret string) *Service {
	return &Service{
		cloudName: cloudName,
		apiKey:    apiKey,
		apiSecret: apiSecret,
		client:    &http.Client{Timeout: 15 * time.Second},
	}
}

func (s *Service) Enabled() bool {
	return s != nil && s.cloudName != "" && s.apiKey != "" && s.apiSecret != ""
}

// UploadParams is handed to the browser, which posts the file straight to
// Cloudinary and then stores the returned URL/public id through the API.
type UploadParams struct {
	CloudName      string   `json:"cloudName"`
	APIKey         string   `json:"apiKey"`
	Timestamp      int64    `json:"timestamp"`
	Signature      string   `json:"signature"`
	Folder         string   `json:"folder"`
	UploadURL      string   `json:"uploadUrl"`
	MaxBytes       int64    `json:"maxBytes"`
	AllowedFormats []string `json:"allowedFormats"`
}

// SignUpload creates a short-lived signature for a restricted image upload.
func (s *Service) SignUpload(folder string, maxBytes int64) (UploadParams, error) {
	if !s.Enabled() {
		return UploadParams{}, errors.New("cloudinary is not configured")
	}
	ts := time.Now().Unix()
	params := map[string]string{
		"folder":    folder,
		"timestamp": strconv.FormatInt(ts, 10),
	}
	return UploadParams{
		CloudName:      s.cloudName,
		APIKey:         s.apiKey,
		Timestamp:      ts,
		Signature:      s.signature(params),
		Folder:         folder,
		UploadURL:      fmt.Sprintf("https://api.cloudinary.com/v1_1/%s/image/upload", s.cloudName),
		MaxBytes:       maxBytes,
		AllowedFormats: []string{"jpg", "jpeg", "png", "webp"},
	}, nil
}

// Delete removes an asset. Missing assets are treated as success.
func (s *Service) Delete(ctx context.Context, publicID string) error {
	if !s.Enabled() || strings.TrimSpace(publicID) == "" {
		return nil
	}
	ts := strconv.FormatInt(time.Now().Unix(), 10)
	form := url.Values{}
	form.Set("public_id", publicID)
	form.Set("timestamp", ts)
	form.Set("api_key", s.apiKey)
	form.Set("signature", s.signature(map[string]string{"public_id": publicID, "timestamp": ts}))

	endpoint := fmt.Sprintf("https://api.cloudinary.com/v1_1/%s/image/destroy", s.cloudName)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, strings.NewReader(form.Encode()))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	resp, err := s.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode >= 300 {
		return fmt.Errorf("cloudinary delete failed: %s: %s", resp.Status, string(body))
	}
	var payload struct {
		Result string `json:"result"`
	}
	if json.Unmarshal(body, &payload) == nil && payload.Result == "not found" {
		return nil
	}
	return nil
}

// signature builds Cloudinary's SHA-1 signature over alphabetically sorted
// parameters followed by the API secret.
func (s *Service) signature(params map[string]string) string {
	keys := make([]string, 0, len(params))
	for k := range params {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	parts := make([]string, 0, len(keys))
	for _, k := range keys {
		parts = append(parts, k+"="+params[k])
	}
	h := sha1.Sum([]byte(strings.Join(parts, "&") + s.apiSecret))
	return hex.EncodeToString(h[:])
}
