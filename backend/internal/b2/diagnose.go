package b2

import (
	"context"
	"fmt"
	"io"
	"net"
	"net/http"
	"strings"
	"time"
)

// Report answers "why do uploads fail?" from the API's side. It never includes
// a credential value: only whether each variable is set.
type Report struct {
	Configured bool        `json:"configured"`
	Endpoint   string      `json:"endpoint,omitempty"`
	Variables  []Variable  `json:"variables"`
	Host       HostCheck   `json:"host"`
	Upload     UploadCheck `json:"upload"`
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
		{Name: "B2_PUBLIC_URL", Set: set(publicBase), Hint: "optional: public base for image links"},
	}
}

// Diagnose resolves the signed host and performs one small write plus delete in
// the bucket. It is meant for the admin screen, not for every request.
func (s *Service) Diagnose(ctx context.Context) Report {
	report := Report{Variables: s.variables()}
	if s == nil || !s.Enabled() {
		return report
	}
	report.Configured = true
	report.Endpoint = s.endpoint
	report.Host = s.lookupHost(ctx)
	if !report.Host.Resolves {
		report.Upload.Detail = "skipped: the signed host does not resolve, so the browser cannot reach B2 either"
		return report
	}
	report.Upload = s.probeUpload(ctx)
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
