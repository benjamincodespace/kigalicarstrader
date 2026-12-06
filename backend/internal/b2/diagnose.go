package b2

import (
	"bytes"
	"context"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"io"
	"log"
	"net"
	"net/http"
	"strings"
	"time"
)

// How a visitor's browser loads a stored photo.
const (
	// DeliveryBucket means the browser fetches the object from the bucket (or
	// the CDN in front of it): the API only redirects, so it pays no bandwidth.
	DeliveryBucket = "bucket"
	// DeliveryAPI means the API streams every photo with its own credentials,
	// which puts the image bytes on the API instance's bandwidth.
	DeliveryAPI = "api"
)

// Report answers "why do uploads fail?" and "are photos still costing the API
// bandwidth?" from the API's side. It never includes a credential value: only
// whether each variable is set.
type Report struct {
	Configured bool        `json:"configured"`
	Endpoint   string      `json:"endpoint,omitempty"`
	Variables  []Variable  `json:"variables"`
	Host       HostCheck   `json:"host"`
	Upload     UploadCheck `json:"upload"`
	Delivery   Delivery    `json:"delivery"`
	Direct     DirectCheck `json:"direct"`
}

// Variable is one setting the API reads, reported by presence only.
type Variable struct {
	Name string `json:"name"`
	Set  bool   `json:"set"`
	Hint string `json:"hint,omitempty"`
}

// HostCheck says whether the host a signed upload points at resolves at all.
// A wrong region shows up here before any credential is used.
type HostCheck struct {
	Name      string   `json:"name"`
	Resolves  bool     `json:"resolves"`
	Addresses []string `json:"addresses,omitempty"`
	Error     string   `json:"error,omitempty"`
}

// UploadCheck is one real write (and delete) against the bucket.
type UploadCheck struct {
	Attempted bool   `json:"attempted"`
	OK        bool   `json:"ok"`
	Status    int    `json:"status,omitempty"`
	Detail    string `json:"detail,omitempty"`
	CleanedUp bool   `json:"cleanedUp,omitempty"`
	Millis    int64  `json:"millis,omitempty"`
}

// Delivery says whether a visitor's browser loads photos from the bucket or
// from the API. Mode is the answer; Reachable is a real read of a probe photo
// through the public address, so a public URL pointing at a private bucket is
// caught here instead of showing up as broken images on the site.
type Delivery struct {
	Mode       string `json:"mode"`
	PublicBase string `json:"publicBase,omitempty"`
	Reachable  bool   `json:"reachable"`
	Status     int    `json:"status,omitempty"`
	Detail     string `json:"detail,omitempty"`
}

// DirectCheck is the bucket's answer to the CORS preflight a browser sends
// before PUTting a photo straight to B2. A browser hides the reason a
// cross-origin PUT failed, so this is where a missing rule becomes visible.
type DirectCheck struct {
	Attempted    bool   `json:"attempted"`
	Origin       string `json:"origin,omitempty"`
	Allowed      bool   `json:"allowed"`
	Status       int    `json:"status,omitempty"`
	AllowOrigin  string `json:"allowOrigin,omitempty"`
	AllowMethods string `json:"allowMethods,omitempty"`
	Detail       string `json:"detail,omitempty"`
}

func (s *Service) variables() []Variable {
	set := func(value string) bool { return strings.TrimSpace(value) != "" }
	var keyID, appKey, bucket, region, publicBase string
	if s != nil {
		keyID, appKey, bucket, region, publicBase = s.keyID, s.appKey, s.bucket, s.region, s.publicBase
	}
	return []Variable{
		{Name: "B2_KEY_ID", Set: set(keyID), Hint: "Application Key ID, not the master key ID"},
		{Name: "B2_APPLICATION_KEY", Set: set(appKey), Hint: "the key's applicationKey secret"},
		{Name: "B2_BUCKET", Set: set(bucket), Hint: "bucket name, not the bucket ID"},
		{Name: "B2_REGION", Set: set(region), Hint: "e.g. eu-central-003"},
		{Name: "B2_PUBLIC_URL", Set: set(publicBase), Hint: "public bucket address or CDN; without it the API serves every photo"},
	}
}

// Diagnose resolves the signed host, performs one small write plus delete in
// the bucket, reads a probe photo back through the public address and asks the
// bucket what it thinks of a browser PUT from origin. It is meant for the
// admin screen, not for every request.
func (s *Service) Diagnose(ctx context.Context, origin string) Report {
	report := Report{Variables: s.variables()}
	if s == nil || !s.Enabled() {
		return report
	}
	report.Configured = true
	report.Endpoint = s.endpoint
	report.Delivery = s.probeDelivery(ctx)
	report.Host = s.lookupHost(ctx)
	if !report.Host.Resolves {
		report.Upload.Detail = "skipped: the signed host does not resolve, so the browser cannot reach B2 either"
		report.Direct.Detail = "skipped: the signed host does not resolve, so no browser can send a PUT"
		return report
	}
	report.Upload = s.probeUpload(ctx)
	report.Direct = s.probeCORS(ctx, origin)
	return report
}

func (s *Service) lookupHost(ctx context.Context) HostCheck {
	check := HostCheck{Name: s.endpoint}
	lookupCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	addrs, err := net.DefaultResolver.LookupHost(lookupCtx, s.endpoint)
	if err != nil {
		check.Error = err.Error()
		return check
	}
	check.Addresses = addrs
	check.Resolves = len(addrs) > 0
	if !check.Resolves {
		check.Error = "no addresses returned"
	}
	return check
}

// probeUpload writes one small object with the same credentials the browser's
// signed URL uses, then deletes it. A success proves the key can write to this
// bucket and that the bucket and region belong together.
func (s *Service) probeUpload(ctx context.Context) UploadCheck {
	check := UploadCheck{Attempted: true}
	key := fmt.Sprintf("diagnostics/probe-%d.txt", time.Now().UnixNano())
	start := time.Now()
	req, err := s.signRequest(ctx, http.MethodPut, canonicalURI(key), "", []byte("kigali car traders storage probe"))
	if err != nil {
		check.Detail = err.Error()
		return check
	}
	resp, err := s.client.Do(req)
	check.Millis = time.Since(start).Milliseconds()
	if err != nil {
		check.Detail = err.Error()
		return check
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 2<<10))
	check.Status = resp.StatusCode
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		check.Detail = strings.TrimSpace(string(body))
		if check.Detail == "" {
			check.Detail = resp.Status
		}
		return check
	}
	check.OK = true
	check.Detail = "wrote a test object to the bucket"
	if err := s.Delete(ctx, key); err != nil {
		check.Detail += "; could not delete it again: " + err.Error()
		return check
	}
	check.CleanedUp = true
	return check
}

// VerifyPublic probes the configured public address and records the result, so
// the boot can decide once whether photos may skip the API. It is a no-op
// without a public address.
func (s *Service) VerifyPublic(ctx context.Context) Delivery {
	delivery := s.probeDelivery(ctx)
	if delivery.Mode == DeliveryBucket && !delivery.Reachable {
		log.Printf("b2: photos fall back to the API — %s", delivery.Detail)
	} else if delivery.Reachable {
		log.Printf("b2: photos are served straight from %s", delivery.PublicBase)
	}
	return delivery
}

// probeDelivery writes one probe photo and reads it back through the address
// visitors use, with no credentials. That is the only way to know whether a
// configured public address really serves the bucket's objects: an address in
// front of a private bucket, or one missing its bucket path, looks configured
// and shows broken images. The result also decides whether the media route
// redirects to that address or keeps streaming, so a wrong address can never
// break a photo on the site.
func (s *Service) probeDelivery(ctx context.Context) Delivery {
	delivery := s.probePublic(ctx)
	s.setPublicVerified(delivery.Reachable)
	return delivery
}

func (s *Service) probePublic(ctx context.Context) Delivery {
	if !s.ConfiguredPublic() {
		return Delivery{
			Mode: DeliveryAPI,
			Detail: "B2_PUBLIC_URL is empty, so the API streams every photo itself and Render carries " +
				"their bandwidth. Set it to the bucket's public address or a CDN to move them off the API.",
		}
	}
	check := Delivery{Mode: DeliveryBucket, PublicBase: s.publicBase}
	data, err := probePhoto()
	if err != nil {
		check.Detail = err.Error()
		return check
	}
	probeCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	key := fmt.Sprintf("diagnostics/public-%d.png", time.Now().UnixNano())
	if err := s.Put(probeCtx, key, "image/png", data); err != nil {
		check.Detail = "could not write a probe photo: " + err.Error()
		return check
	}
	// The probe is removed even when the read below fails, and with a context
	// of its own so an expired request cannot leave it behind.
	defer func() {
		cleanupCtx, cleanupCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanupCancel()
		_ = s.Delete(cleanupCtx, key)
	}()
	req, err := http.NewRequestWithContext(probeCtx, http.MethodGet, s.PublicURL(key), nil)
	if err != nil {
		check.Detail = err.Error()
		return check
	}
	resp, err := s.client.Do(req)
	if err != nil {
		check.Detail = "the public address could not be reached: " + err.Error()
		return check
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	check.Status = resp.StatusCode
	if resp.StatusCode == http.StatusOK && bytes.Equal(body, data) {
		check.Reachable = true
		check.Detail = "The public address served a probe photo without credentials, so photos skip the API."
		return check
	}
	check.Detail = fmt.Sprintf(
		"The public address answered HTTP %d instead of the probe photo, so visitors would see broken "+
			"images. Make the bucket public, or point B2_PUBLIC_URL at a CDN in front of it.", resp.StatusCode)
	return check
}

// probeCORS sends the preflight a browser sends before a cross-origin PUT.
// Only a matching CORS rule on the bucket lets the browser upload a photo
// itself; when that fails, the site falls back to relaying the photo through
// the API, which is what the bandwidth saving depends on avoiding.
func (s *Service) probeCORS(ctx context.Context, origin string) DirectCheck {
	check := DirectCheck{Attempted: true, Origin: strings.TrimSpace(origin)}
	requestOrigin := check.Origin
	if requestOrigin == "" {
		// No Origin means the caller is not a browser; "*" is the broadest
		// question this probe can ask without guessing a site address.
		requestOrigin = "*"
	}
	probeCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(probeCtx, http.MethodOptions, s.scheme+"://"+s.endpoint+"/", nil)
	if err != nil {
		check.Detail = err.Error()
		return check
	}
	req.Header.Set("Origin", requestOrigin)
	req.Header.Set("Access-Control-Request-Method", http.MethodPut)
	req.Header.Set("Access-Control-Request-Headers", "content-type")
	resp, err := s.client.Do(req)
	if err != nil {
		check.Detail = "the preflight could not be sent: " + err.Error()
		return check
	}
	defer resp.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4<<10))
	check.Status = resp.StatusCode
	check.AllowOrigin = resp.Header.Get("Access-Control-Allow-Origin")
	check.AllowMethods = resp.Header.Get("Access-Control-Allow-Methods")
	switch {
	case resp.StatusCode < 200 || resp.StatusCode >= 300:
		check.Detail = fmt.Sprintf(
			"The bucket answered the preflight with HTTP %d: no CORS rule allows a browser PUT, so "+
				"photos are uploaded through the API instead.", resp.StatusCode)
	case check.AllowOrigin != requestOrigin && check.AllowOrigin != "*":
		check.Detail = fmt.Sprintf(
			"The CORS rule does not allow this site's origin (it answered %q), so the browser uploads "+
				"through the API instead.", check.AllowOrigin)
	case !hasMethod(check.AllowMethods, http.MethodPut):
		check.Detail = fmt.Sprintf(
			"The CORS rule does not allow PUT (it answered %q), so the browser uploads through the API "+
				"instead.", check.AllowMethods)
	default:
		check.Allowed = true
		check.Detail = "The bucket allows a browser PUT from this site, so photos can upload straight to B2."
	}
	return check
}

func hasMethod(list, method string) bool {
	for _, item := range strings.Split(list, ",") {
		if strings.EqualFold(strings.TrimSpace(item), method) {
			return true
		}
	}
	return false
}

// probePhoto is a valid 2x2 PNG, needed because the bucket only accepts the
// image types this service stores.
func probePhoto() ([]byte, error) {
	img := image.NewRGBA(image.Rect(0, 0, 2, 2))
	fill := color.RGBA{R: 37, G: 99, B: 235, A: 255}
	for x := 0; x < 2; x++ {
		for y := 0; y < 2; y++ {
			img.Set(x, y, fill)
		}
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}
