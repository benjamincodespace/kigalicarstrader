// Package b2 talks to a Backblaze B2 bucket through its S3-compatible API.
//
// Listing photos are uploaded straight from the browser: the API signs a
// short-lived PUT URL, so the application key never leaves the server and no
// image bytes pass through this process. The same credentials delete objects
// when a listing is removed.
package b2

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

const (
	unsignedPayload = "UNSIGNED-PAYLOAD"
	presignTTL      = 15 * time.Minute
)

// Service signs and manages objects in one bucket.
type Service struct {
	keyID      string
	appKey     string
	bucket     string
	region     string
	publicBase string
	scheme     string
	endpoint   string
	client     *http.Client
}

// New builds the client. publicBase is the address visitors load images from
// (the bucket's public URL, or a CDN in front of it); when it is empty the S3
// endpoint is used.
func New(keyID, appKey, bucket, region, publicBase string) *Service {
	bucket = strings.TrimSpace(bucket)
	region = strings.TrimSpace(region)
	return &Service{
		keyID:      strings.TrimSpace(keyID),
		appKey:     strings.TrimSpace(appKey),
		bucket:     bucket,
		region:     region,
		publicBase: strings.TrimRight(strings.TrimSpace(publicBase), "/"),
		scheme:     "https",
		endpoint:   bucket + ".s3." + region + ".backblazeb2.com",
		client:     &http.Client{Timeout: 20 * time.Second},
	}
}

// Enabled reports whether uploads can be signed. A missing region or bucket is
// as fatal as a missing key: without them the endpoint cannot be built.
func (s *Service) Enabled() bool {
	return s != nil && s.keyID != "" && s.appKey != "" && s.bucket != "" && s.region != ""
}

// Upload is handed to the browser, which PUTs the file to B2 directly. Headers
// must be sent exactly as given: Content-Type and Content-Length are signed, so
// the bucket rejects a body that is not the size the API was told.
type Upload struct {
	URL       string            `json:"uploadUrl"`
	Method    string            `json:"method"`
	Key       string            `json:"key"`
	PublicURL string            `json:"publicUrl"`
	Headers   map[string]string `json:"headers"`
}

// ContentType maps an allowed extension to the media type that gets signed.
func ContentType(ext string) (string, bool) {
	switch strings.ToLower(strings.TrimPrefix(strings.TrimSpace(ext), ".")) {
	case "jpg", "jpeg":
		return "image/jpeg", true
	case "png":
		return "image/png", true
	case "webp":
		return "image/webp", true
	default:
		return "", false
	}
}

// ObjectKey mints the key for a new upload. The owner's id is part of the key,
// which is what lets deletion prove ownership without a database lookup, and
// the client never chooses the name.
func (s *Service) ObjectKey(folder, ownerID, ext string) (string, error) {
	folder = strings.Trim(strings.TrimSpace(folder), "/")
	if folder != "vehicles" && folder != "avatars" {
		return "", errors.New("b2: unsupported folder")
	}
	if ownerID == "" {
		return "", errors.New("b2: empty owner")
	}
	if _, ok := ContentType(ext); !ok {
		return "", errors.New("b2: unsupported image type")
	}
	suffix := make([]byte, 6)
	if _, err := rand.Read(suffix); err != nil {
		return "", err
	}
	ext = strings.ToLower(strings.TrimPrefix(strings.TrimSpace(ext), "."))
	if ext == "jpeg" {
		ext = "jpg"
	}
	return fmt.Sprintf("%s/%s/%d-%s.%s", folder, ownerID, time.Now().UnixNano(), hex.EncodeToString(suffix), ext), nil
}

// PublicURL is the address a stored key is served from.
func (s *Service) PublicURL(key string) string {
	base := s.publicBase
	if base == "" {
		base = s.scheme + "://" + s.endpoint
	}
	return base + canonicalURI(key)
}

// ErrTooLarge means the declared file size is outside what this deployment
// accepts; the API refuses to sign it at all.
var ErrTooLarge = errors.New("b2: file is too large")

// PresignPut signs one PUT for exactly contentLength bytes. The body itself is
// unsigned (the server never sees it) but Content-Type and Content-Length are
// signed, so B2 rejects a different length or type with a signature mismatch
// instead of storing an oversized object.
func (s *Service) PresignPut(key, contentType string, contentLength, maxBytes int64, ttl time.Duration) (Upload, error) {
	if !s.Enabled() {
		return Upload{}, errors.New("b2 is not configured")
	}
	key = strings.TrimPrefix(strings.TrimSpace(key), "/")
	if key == "" {
		return Upload{}, errors.New("b2: empty object key")
	}
	switch contentType {
	case "image/jpeg", "image/png", "image/webp":
	default:
		return Upload{}, errors.New("b2: unsupported content type")
	}
	if contentLength <= 0 {
		return Upload{}, errors.New("b2: file size is required")
	}
	if maxBytes > 0 && contentLength > maxBytes {
		return Upload{}, ErrTooLarge
	}
	if ttl <= 0 || ttl > 7*24*time.Hour {
		ttl = presignTTL
	}

	now := time.Now().UTC()
	amzDate := now.Format("20060102T150405Z")
	dateStamp := now.Format("20060102")
	scope := dateStamp + "/" + s.region + "/s3/aws4_request"

	signedHeaders := "content-length;content-type;host"
	length := strconv.FormatInt(contentLength, 10)
	query := url.Values{}
	query.Set("X-Amz-Algorithm", "AWS4-HMAC-SHA256")
	query.Set("X-Amz-Content-Sha256", unsignedPayload)
	query.Set("X-Amz-Credential", s.keyID+"/"+scope)
	query.Set("X-Amz-Date", amzDate)
	query.Set("X-Amz-Expires", strconv.Itoa(int(ttl.Seconds())))
	query.Set("X-Amz-SignedHeaders", signedHeaders)
	canonicalQuery := query.Encode()

	uri := canonicalURI(key)
	canonicalRequest := strings.Join([]string{
		http.MethodPut,
		uri,
		canonicalQuery,
		"content-length:" + length + "\n" +
			"content-type:" + contentType + "\n" +
			"host:" + s.endpoint + "\n",
		signedHeaders,
		unsignedPayload,
	}, "\n")

	signature := s.sign(dateStamp, amzDate, scope, canonicalRequest)

	return Upload{
		URL:       s.scheme + "://" + s.endpoint + uri + "?" + canonicalQuery + "&X-Amz-Signature=" + signature,
		Method:    http.MethodPut,
		Key:       key,
		PublicURL: s.PublicURL(key),
		// Content-Length is deliberately absent: browsers set it from the body
		// and refuse to let script change it. The signature covers their value.
		Headers: map[string]string{"Content-Type": contentType},
	}, nil
}

// Delete removes one object. A missing object counts as deleted, so removing a
// listing twice never fails.
func (s *Service) Delete(ctx context.Context, key string) error {
	if !s.Enabled() || strings.TrimSpace(key) == "" {
		return nil
	}
	key = strings.TrimPrefix(strings.TrimSpace(key), "/")

	now := time.Now().UTC()
	amzDate := now.Format("20060102T150405Z")
	dateStamp := now.Format("20060102")
	scope := dateStamp + "/" + s.region + "/s3/aws4_request"

	payloadHash := sha256Hex("")
	signedHeaders := "host;x-amz-content-sha256;x-amz-date"
	uri := canonicalURI(key)
	canonicalRequest := strings.Join([]string{
		http.MethodDelete,
		uri,
		"",
		"host:" + s.endpoint + "\n" +
			"x-amz-content-sha256:" + payloadHash + "\n" +
			"x-amz-date:" + amzDate + "\n",
		signedHeaders,
		payloadHash,
	}, "\n")
	signature := s.sign(dateStamp, amzDate, scope, canonicalRequest)

	req, err := http.NewRequestWithContext(ctx, http.MethodDelete, s.scheme+"://"+s.endpoint+uri, nil)
	if err != nil {
		return err
	}
	req.Header.Set("x-amz-content-sha256", payloadHash)
	req.Header.Set("x-amz-date", amzDate)
	req.Header.Set("Authorization", "AWS4-HMAC-SHA256 Credential="+s.keyID+"/"+scope+
		", SignedHeaders="+signedHeaders+", Signature="+signature)

	resp, err := s.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return nil
	}
	if resp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<16))
		return fmt.Errorf("b2 delete %s: %s: %s", key, resp.Status, strings.TrimSpace(string(body)))
	}
	return nil
}

// sign builds the SigV4 signature for a canonical request.
func (s *Service) sign(dateStamp, amzDate, scope, canonicalRequest string) string {
	stringToSign := strings.Join([]string{
		"AWS4-HMAC-SHA256",
		amzDate,
		scope,
		sha256Hex(canonicalRequest),
	}, "\n")
	key := hmacSHA256([]byte("AWS4"+s.appKey), dateStamp)
	key = hmacSHA256(key, s.region)
	key = hmacSHA256(key, "s3")
	key = hmacSHA256(key, "aws4_request")
	return hex.EncodeToString(hmacSHA256(key, stringToSign))
}

// canonicalURI escapes each path segment but keeps the slashes, which is what
// SigV4 expects for an object key.
func canonicalURI(key string) string {
	parts := strings.Split(strings.TrimPrefix(key, "/"), "/")
	for i, part := range parts {
		parts[i] = url.PathEscape(part)
	}
	return "/" + strings.Join(parts, "/")
}

func sha256Hex(s string) string {
	sum := sha256.Sum256([]byte(s))
	return hex.EncodeToString(sum[:])
}

func hmacSHA256(key []byte, data string) []byte {
	mac := hmac.New(sha256.New, key)
	mac.Write([]byte(data))
	return mac.Sum(nil)
}
