// Package b2 talks to a Backblaze B2 bucket through its S3-compatible API.
//
// The browser uploads straight to the bucket with a presigned PUT, and visitors
// load the stored objects from the bucket's public URL or the CDN in front of
// it, so neither the upload nor the download bytes pass through the API. Put
// and Open back the relayed fallback used when no public address is configured
// (and by the storage diagnostic). The same credentials delete objects when a
// listing is removed.
package b2

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync/atomic"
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
	// publicOK is set only after the public address has actually served a
	// probe photo (at boot, or from the admin storage check). A configured
	// address that has not proven itself must not be handed to visitors: a
	// public URL in front of a private bucket, or one missing its bucket path,
	// makes every photo a broken image, while the media route still works.
	publicOK atomic.Bool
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
		publicBase: normalizePublicBase(publicBase, bucket),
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

// ConfiguredPublic reports whether a public address was configured, before it
// has been proven to serve the bucket.
func (s *Service) ConfiguredPublic() bool {
	return s != nil && s.publicBase != ""
}

// PublicEnabled reports whether visitors may load objects straight from the
// bucket (or the CDN in front of it). It is true only when a public address is
// configured and has served a probe photo: an unproven address keeps every
// photo on the media route, which still works, instead of showing a broken
// image wherever the address is wrong or the bucket is private.
func (s *Service) PublicEnabled() bool {
	return s.ConfiguredPublic() && s.publicOK.Load()
}

// setPublicVerified records the result of the probe photo read. The admin
// storage check calls it on every run, so fixing the address on the API host
// and re-running the check applies the change without a restart, and a broken
// address falls back to the API immediately.
func (s *Service) setPublicVerified(ok bool) {
	if s != nil {
		s.publicOK.Store(ok)
	}
}

// normalizePublicBase fills in the bucket path for the two Backblaze download
// hosts people paste by hand: the friendly host answers only under
// "/file/<bucket>" and the S3 host only under "/<bucket>". A URL missing that
// path 404s every photo, which looks exactly like a broken upload. A custom
// domain, or a URL that already has a path, is left alone.
func normalizePublicBase(raw, bucket string) string {
	base := strings.TrimRight(strings.TrimSpace(raw), "/")
	if base == "" || bucket == "" {
		return base
	}
	parsed, err := url.Parse(base)
	if err != nil || parsed.Host == "" {
		return base
	}
	if parsed.Path != "" && parsed.Path != "/" {
		return base
	}
	host := strings.ToLower(parsed.Hostname())
	if !strings.HasSuffix(host, ".backblazeb2.com") {
		return base
	}
	label := strings.TrimSuffix(host, ".backblazeb2.com")
	switch {
	case strings.HasPrefix(label, "s3."):
		return base + "/" + bucket
	case isDownloadHost(label):
		return base + "/file/" + bucket
	}
	// Virtual-hosted form (https://<bucket>.s3.<region>.backblazeb2.com) needs
	// nothing added: the bucket is already in the host.
	return base
}

// isDownloadHost matches Backblaze's friendly hosts, f001 … f999.
func isDownloadHost(label string) bool {
	if len(label) < 2 || label[0] != 'f' {
		return false
	}
	for _, r := range label[1:] {
		if r < '0' || r > '9' {
			return false
		}
	}
	return true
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
	// Announcement photos sit beside listing photos and avatars. A folder the
	// API can ask for but this list does not know fails here, after the caller
	// has already accepted the request, so it surfaces as a bare 500.
	switch folder {
	case "vehicles", "avatars", "announcements":
	default:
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

// ErrNotFound means the bucket has no object under that key.
var ErrNotFound = errors.New("b2: object not found")

// Open reads one stored object. It backs the media route that serves photos to
// visitors: the bucket can stay private, so no read permission ever has to be
// granted to the public.
func (s *Service) Open(ctx context.Context, key string) (io.ReadCloser, int64, error) {
	if !s.Enabled() {
		return nil, 0, errors.New("b2 is not configured")
	}
	key = strings.TrimPrefix(strings.TrimSpace(key), "/")
	if key == "" {
		return nil, 0, errors.New("b2: empty object key")
	}
	req, err := s.newSigned(ctx, http.MethodGet, canonicalURI(key), "")
	if err != nil {
		return nil, 0, err
	}
	resp, err := s.client.Do(req)
	if err != nil {
		return nil, 0, err
	}
	if resp.StatusCode == http.StatusNotFound {
		resp.Body.Close()
		return nil, 0, ErrNotFound
	}
	if resp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<16))
		resp.Body.Close()
		return nil, 0, fmt.Errorf("b2 get %s: %s: %s", key, resp.Status, strings.TrimSpace(string(body)))
	}
	return resp.Body, resp.ContentLength, nil
}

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

// Put stores one object with the deployment's own credentials. It backs the
// relayed upload route, which is the fallback when the bucket has no CORS rule
// for the site yet: the bytes travel browser -> API -> bucket. Content-Type is
// not part of the signature here, so it can be set for the stored object
// without a second signing pass.
func (s *Service) Put(ctx context.Context, key, contentType string, data []byte) error {
	if !s.Enabled() {
		return errors.New("b2 is not configured")
	}
	key = strings.TrimPrefix(strings.TrimSpace(key), "/")
	if key == "" {
		return errors.New("b2: empty object key")
	}
	switch contentType {
	case "image/jpeg", "image/png", "image/webp":
	default:
		return errors.New("b2: unsupported content type")
	}
	if len(data) == 0 {
		return errors.New("b2: empty body")
	}
	req, err := s.signRequest(ctx, http.MethodPut, canonicalURI(key), "", data)
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", contentType)
	resp, err := s.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<16))
		return fmt.Errorf("b2 put %s: %s: %s", key, resp.Status, strings.TrimSpace(string(body)))
	}
	return nil
}

// Delete removes one object. A missing object counts as deleted, so removing a
// listing twice never fails.
func (s *Service) Delete(ctx context.Context, key string) error {
	if !s.Enabled() || strings.TrimSpace(key) == "" {
		return nil
	}
	key = strings.TrimPrefix(strings.TrimSpace(key), "/")
	req, err := s.newSigned(ctx, http.MethodDelete, canonicalURI(key), "")
	if err != nil {
		return err
	}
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

// Object is one stored file as the bucket reports it.
type Object struct {
	Key          string
	Size         int64
	LastModified time.Time
}

// List walks every object under prefix, following continuation tokens. It is
// used by the orphan audit, so it must see the whole prefix, not one page.
func (s *Service) List(ctx context.Context, prefix string) ([]Object, error) {
	if !s.Enabled() {
		return nil, errors.New("b2 is not configured")
	}
	var out []Object
	token := ""
	for {
		objects, next, err := s.listPage(ctx, prefix, token)
		if err != nil {
			return nil, err
		}
		out = append(out, objects...)
		if next == "" {
			return out, nil
		}
		token = next
	}
}

func (s *Service) listPage(ctx context.Context, prefix, token string) ([]Object, string, error) {
	query := url.Values{}
	query.Set("list-type", "2")
	query.Set("max-keys", "1000")
	if prefix != "" {
		query.Set("prefix", prefix)
	}
	if token != "" {
		query.Set("continuation-token", token)
	}
	req, err := s.newSigned(ctx, http.MethodGet, "/", query.Encode())
	if err != nil {
		return nil, "", err
	}
	resp, err := s.client.Do(req)
	if err != nil {
		return nil, "", err
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	if resp.StatusCode >= 300 {
		return nil, "", fmt.Errorf("b2 list %q: %s: %s", prefix, resp.Status, strings.TrimSpace(string(body)))
	}
	var page struct {
		Contents []struct {
			Key          string `xml:"Key"`
			Size         int64  `xml:"Size"`
			LastModified string `xml:"LastModified"`
		} `xml:"Contents"`
		IsTruncated           bool   `xml:"IsTruncated"`
		NextContinuationToken string `xml:"NextContinuationToken"`
	}
	if err := xml.Unmarshal(body, &page); err != nil {
		return nil, "", fmt.Errorf("b2 list %q: %w", prefix, err)
	}
	objects := make([]Object, 0, len(page.Contents))
	for _, item := range page.Contents {
		modified, _ := time.Parse(time.RFC3339, item.LastModified)
		objects = append(objects, Object{Key: item.Key, Size: item.Size, LastModified: modified})
	}
	if !page.IsTruncated {
		return objects, "", nil
	}
	return objects, page.NextContinuationToken, nil
}

// newSigned builds a SigV4-signed request with no body for the server's own
// bucket.
func (s *Service) newSigned(ctx context.Context, method, uri, canonicalQuery string) (*http.Request, error) {
	return s.signRequest(ctx, method, uri, canonicalQuery, nil)
}

// signRequest signs one request for the bucket. A nil payload keeps the
// bodyless form used by delete and list; a payload is hashed into the
// signature, which is what the storage diagnostic's test write needs.
func (s *Service) signRequest(ctx context.Context, method, uri, canonicalQuery string, payload []byte) (*http.Request, error) {
	now := time.Now().UTC()
	amzDate := now.Format("20060102T150405Z")
	dateStamp := now.Format("20060102")
	scope := dateStamp + "/" + s.region + "/s3/aws4_request"

	payloadHash := sha256Hex(string(payload))
	signedHeaders := "host;x-amz-content-sha256;x-amz-date"
	canonicalRequest := strings.Join([]string{
		method,
		uri,
		canonicalQuery,
		"host:" + s.endpoint + "\n" +
			"x-amz-content-sha256:" + payloadHash + "\n" +
			"x-amz-date:" + amzDate + "\n",
		signedHeaders,
		payloadHash,
	}, "\n")
	signature := s.sign(dateStamp, amzDate, scope, canonicalRequest)

	target := s.scheme + "://" + s.endpoint + uri
	if canonicalQuery != "" {
		target += "?" + canonicalQuery
	}
	var body io.Reader
	if payload != nil {
		body = bytes.NewReader(payload)
	}
	req, err := http.NewRequestWithContext(ctx, method, target, body)
	if err != nil {
		return nil, err
	}
	req.Header.Set("x-amz-content-sha256", payloadHash)
	req.Header.Set("x-amz-date", amzDate)
	req.Header.Set("Authorization", "AWS4-HMAC-SHA256 Credential="+s.keyID+"/"+scope+
		", SignedHeaders="+signedHeaders+", Signature="+signature)
	return req, nil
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
