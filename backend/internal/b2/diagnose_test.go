package b2

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestDiagnoseReportsMissingConfiguration(t *testing.T) {
	svc := New("", "", "", "", "")
	report := svc.Diagnose(context.Background(), "https://kigalicarstrader.com")
	if report.Configured {
		t.Fatal("an empty service must not report itself configured")
	}
	if len(report.Variables) != 5 {
		t.Fatalf("variables = %d, want 5", len(report.Variables))
	}
	for _, variable := range report.Variables {
		if variable.Set {
			t.Errorf("%s reported as set on an empty service", variable.Name)
		}
	}
	if report.Upload.Attempted {
		t.Error("no upload may be attempted without credentials")
	}
	if report.Direct.Attempted {
		t.Error("no preflight may be sent without credentials")
	}
	if report.Host.Name != "" {
		t.Errorf("host = %q, want empty when unconfigured", report.Host.Name)
	}
	if report.Delivery.Mode != "" {
		t.Errorf("delivery mode = %q, want empty when unconfigured", report.Delivery.Mode)
	}
}

// A partially configured service is treated as unconfigured: without a region
// the endpoint cannot be built, so nothing can be signed or probed.
func TestDiagnoseRequiresEveryValue(t *testing.T) {
	svc := New("key", "secret", "bucket", "", "")
	report := svc.Diagnose(context.Background(), "")
	if report.Configured {
		t.Fatal("a missing region must keep the service unconfigured")
	}
	if report.Upload.Attempted {
		t.Error("no upload may be attempted without a region")
	}
	byName := map[string]bool{}
	for _, variable := range report.Variables {
		byName[variable.Name] = variable.Set
	}
	if !byName["B2_KEY_ID"] || !byName["B2_APPLICATION_KEY"] || !byName["B2_BUCKET"] {
		t.Errorf("set values not reported: %+v", report.Variables)
	}
	if byName["B2_REGION"] {
		t.Error("B2_REGION reported as set while it is empty")
	}
}

func TestNilServiceDiagnoseIsSafe(t *testing.T) {
	var svc *Service
	report := svc.Diagnose(context.Background(), "")
	if report.Configured || len(report.Variables) != 5 {
		t.Fatalf("report = %+v", report)
	}
}

// The two Backblaze download hosts people paste by hand need their bucket path
// added, or every photo 404s.
func TestPublicBaseIsNormalised(t *testing.T) {
	cases := []struct{ in, want string }{
		{"https://f003.backblazeb2.com", "https://f003.backblazeb2.com/file/kigalicarstrader"},
		{"https://f003.backblazeb2.com/", "https://f003.backblazeb2.com/file/kigalicarstrader"},
		{"https://s3.eu-central-003.backblazeb2.com", "https://s3.eu-central-003.backblazeb2.com/kigalicarstrader"},
		{"https://kigalicarstrader.s3.eu-central-003.backblazeb2.com", "https://kigalicarstrader.s3.eu-central-003.backblazeb2.com"},
		{"https://f003.backblazeb2.com/file/kigalicarstrader", "https://f003.backblazeb2.com/file/kigalicarstrader"},
		{"https://cdn.example.com/photos", "https://cdn.example.com/photos"},
		{"https://cdn.example.com", "https://cdn.example.com"},
	}
	for _, c := range cases {
		got := New("key", "secret", "kigalicarstrader", "eu-central-003", c.in).publicBase
		if got != c.want {
			t.Errorf("normalize(%q) = %q, want %q", c.in, got, c.want)
		}
	}
}

// A configured address is not used until a probe photo comes back from it.
func TestPublicDeliveryNeedsAProvenAddress(t *testing.T) {
	svc := New("key", "secret", "bucket", "eu-central-003", "https://f003.backblazeb2.com")
	if !svc.ConfiguredPublic() {
		t.Fatal("the address must count as configured")
	}
	if svc.PublicEnabled() {
		t.Fatal("an unproven address must not serve photos")
	}
	svc.setPublicVerified(true)
	if !svc.PublicEnabled() {
		t.Fatal("a proven address must serve photos")
	}
	svc.setPublicVerified(false)
	if svc.PublicEnabled() {
		t.Fatal("a failed address must fall back to the API")
	}
}

// The probe photo is written and read back through the public address; a 200
// with the same bytes is what switches photos over to the bucket.
func TestDeliveryProbeSwitchesToTheBucket(t *testing.T) {
	var stored []byte
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodPut:
			stored, _ = io.ReadAll(r.Body)
			w.WriteHeader(http.StatusOK)
		case http.MethodGet:
			_, _ = w.Write(stored)
		case http.MethodDelete:
			w.WriteHeader(http.StatusOK)
		default:
			w.WriteHeader(http.StatusMethodNotAllowed)
		}
	}))
	defer srv.Close()

	svc := New("key", "secret", "bucket", "eu-central-003", srv.URL)
	svc.scheme = "http"
	svc.endpoint = strings.TrimPrefix(srv.URL, "http://")

	delivery := svc.probeDelivery(context.Background())
	if delivery.Mode != DeliveryBucket {
		t.Fatalf("mode = %q, want %q", delivery.Mode, DeliveryBucket)
	}
	if !delivery.Reachable {
		t.Fatalf("the probe photo did not come back: %+v", delivery)
	}
	if !svc.PublicEnabled() {
		t.Fatal("a proven address must switch photos to the bucket")
	}
}

// A public address that answers 404 (private bucket, or a URL missing its
// bucket path) must leave photos on the media route instead of breaking them.
func TestDeliveryProbeKeepsTheAPIWhenTheReadFails(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()

	svc := New("key", "secret", "bucket", "eu-central-003", srv.URL)
	svc.scheme = "http"
	svc.endpoint = strings.TrimPrefix(srv.URL, "http://")
	// Pretend the address had been working, so the test proves a failure turns
	// it off again rather than only never turning it on.
	svc.setPublicVerified(true)

	delivery := svc.probeDelivery(context.Background())
	if delivery.Reachable {
		t.Fatalf("a 404 must not count as reachable: %+v", delivery)
	}
	if svc.PublicEnabled() {
		t.Fatal("photos must fall back to the API when the public read fails")
	}
}

// Without a public address the API streams the bytes, and the report must say
// so: that is the mode Render pays for.
func TestDeliveryWithoutPublicAddressIsTheAPI(t *testing.T) {
	svc := New("key", "secret", "bucket", "eu-central-003", "")
	delivery := svc.probeDelivery(context.Background())
	if delivery.Mode != DeliveryAPI {
		t.Fatalf("mode = %q, want %q", delivery.Mode, DeliveryAPI)
	}
	if delivery.Reachable {
		t.Error("nothing can be reachable without a public address")
	}
}

func TestPreflightAllowed(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodOptions {
			t.Errorf("method = %s, want OPTIONS", r.Method)
		}
		if r.Header.Get("Access-Control-Request-Method") != http.MethodPut {
			t.Errorf("request method header = %q", r.Header.Get("Access-Control-Request-Method"))
		}
		w.Header().Set("Access-Control-Allow-Origin", r.Header.Get("Origin"))
		w.Header().Set("Access-Control-Allow-Methods", "PUT, GET")
		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()

	svc := New("key", "secret", "bucket", "eu-central-003", "")
	svc.scheme = "http"
	svc.endpoint = strings.TrimPrefix(srv.URL, "http://")

	check := svc.probeCORS(context.Background(), "https://kigalicarstrader.com")
	if !check.Allowed {
		t.Fatalf("allowed = false: %+v", check)
	}
	if check.Origin != "https://kigalicarstrader.com" {
		t.Errorf("origin = %q", check.Origin)
	}
}

// A bucket with no CORS rule answers the preflight with a non-2xx status; that
// must read as "direct uploads will fall back to the API", not as healthy.
func TestPreflightWithoutACORSRuleIsRefused(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusForbidden)
	}))
	defer srv.Close()

	svc := New("key", "secret", "bucket", "eu-central-003", "")
	svc.scheme = "http"
	svc.endpoint = strings.TrimPrefix(srv.URL, "http://")

	check := svc.probeCORS(context.Background(), "https://kigalicarstrader.com")
	if check.Allowed {
		t.Fatalf("allowed = true for a refused preflight: %+v", check)
	}
	if check.Status != http.StatusForbidden {
		t.Errorf("status = %d, want 403", check.Status)
	}
	if !strings.Contains(check.Detail, "CORS") {
		t.Errorf("detail = %q, want the missing CORS rule named", check.Detail)
	}
}

// A rule that exists but allows another origin is still not usable by this
// site, which is the case a same-bucket smoke test would miss.
func TestPreflightWithAnotherOriginIsRefused(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "https://someone-else.example")
		w.Header().Set("Access-Control-Allow-Methods", "PUT")
		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()

	svc := New("key", "secret", "bucket", "eu-central-003", "")
	svc.scheme = "http"
	svc.endpoint = strings.TrimPrefix(srv.URL, "http://")

	check := svc.probeCORS(context.Background(), "https://kigalicarstrader.com")
	if check.Allowed {
		t.Fatalf("allowed = true for a foreign origin: %+v", check)
	}
	if !strings.Contains(check.Detail, "origin") {
		t.Errorf("detail = %q, want the origin named", check.Detail)
	}
}
