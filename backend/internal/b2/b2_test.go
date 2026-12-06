package b2

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestEnabledRequiresEverySetting(t *testing.T) {
	cases := []struct {
		name string
		svc  *Service
		want bool
	}{
		{"complete", New("id", "secret", "bucket", "us-west-004", ""), true},
		{"no key id", New("", "secret", "bucket", "us-west-004", ""), false},
		{"no app key", New("id", "", "bucket", "us-west-004", ""), false},
		{"no bucket", New("id", "secret", "", "us-west-004", ""), false},
		{"no region", New("id", "secret", "bucket", "", ""), false},
		{"nil", nil, false},
	}
	for _, tc := range cases {
		if got := tc.svc.Enabled(); got != tc.want {
			t.Errorf("%s: Enabled() = %v, want %v", tc.name, got, tc.want)
		}
	}
}

func TestObjectKeyNamespacesByOwner(t *testing.T) {
	svc := New("id", "secret", "bucket", "us-west-004", "")
	key, err := svc.ObjectKey("vehicles", "64b7f0c2e1a2b3c4d5e6f708", "JPG")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(key, "vehicles/64b7f0c2e1a2b3c4d5e6f708/") {
		t.Fatalf("key = %q", key)
	}
	if !strings.HasSuffix(key, ".jpg") {
		t.Fatalf("extension not normalised: %q", key)
	}
	if strings.Contains(key, "..") {
		t.Fatalf("key = %q", key)
	}
	avatar, err := svc.ObjectKey("avatars", "64b7f0c2e1a2b3c4d5e6f708", "png")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(avatar, "avatars/") {
		t.Fatalf("avatar key = %q", avatar)
	}

	// Announcement photos go through the same minter; a folder it refuses turns
	// an admin upload into a bare 500.
	announcement, err := svc.ObjectKey("announcements", "64b7f0c2e1a2b3c4d5e6f708", "jpeg")
	if err != nil {
		t.Fatalf("announcements folder: %v", err)
	}
	if !strings.HasPrefix(announcement, "announcements/64b7f0c2e1a2b3c4d5e6f708/") {
		t.Fatalf("announcement key = %q", announcement)
	}
}

func TestObjectKeyRejectsWhatItCannotTrust(t *testing.T) {
	svc := New("id", "secret", "bucket", "us-west-004", "")
	if _, err := svc.ObjectKey("../../etc", "owner", "jpg"); err == nil {
		t.Fatal("expected an unsupported folder error")
	}
	if _, err := svc.ObjectKey("vehicles", "", "jpg"); err == nil {
		t.Fatal("expected an empty owner error")
	}
	if _, err := svc.ObjectKey("vehicles", "owner", "svg"); err == nil {
		t.Fatal("expected an unsupported type error")
	}
}

func TestPresignPutSignsContentTypeAndHost(t *testing.T) {
	svc := New("keyid", "appkey", "mybucket", "us-west-004", "")
	upload, err := svc.PresignPut("vehicles/abc/1-photo.jpg", "image/jpeg", 2048, 5<<20, time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(upload.URL, "https://mybucket.s3.us-west-004.backblazeb2.com/vehicles/abc/1-photo.jpg?") {
		t.Fatalf("url = %q", upload.URL)
	}
	checks := []string{
		"X-Amz-Algorithm=AWS4-HMAC-SHA256",
		"X-Amz-Content-Sha256=UNSIGNED-PAYLOAD",
		"X-Amz-Credential=keyid%2F",
		"X-Amz-Expires=60",
		"X-Amz-SignedHeaders=content-length%3Bcontent-type%3Bhost",
		"X-Amz-Signature=",
	}
	for _, want := range checks {
		if !strings.Contains(upload.URL, want) {
			t.Errorf("url is missing %q: %s", want, upload.URL)
		}
	}
	if len(upload.URL[strings.Index(upload.URL, "X-Amz-Signature=")+len("X-Amz-Signature="):]) != 64 {
		t.Errorf("signature is not a hex sha256: %s", upload.URL)
	}
	if upload.Method != http.MethodPut || upload.Key != "vehicles/abc/1-photo.jpg" {
		t.Fatalf("upload = %+v", upload)
	}
	if upload.Headers["Content-Type"] != "image/jpeg" {
		t.Fatalf("headers = %v", upload.Headers)
	}
	if upload.PublicURL != "https://mybucket.s3.us-west-004.backblazeb2.com/vehicles/abc/1-photo.jpg" {
		t.Fatalf("public url = %q", upload.PublicURL)
	}
}

func TestPresignPutUsesTheCDNBaseWhenSet(t *testing.T) {
	svc := New("id", "secret", "bucket", "us-west-004", "https://cdn.kigalicarstrader.com/")
	if got := svc.PublicURL("vehicles/a/1.jpg"); got != "https://cdn.kigalicarstrader.com/vehicles/a/1.jpg" {
		t.Fatalf("public url = %q", got)
	}
}

func TestPresignPutRefusesBadInput(t *testing.T) {
	svc := New("id", "secret", "bucket", "us-west-004", "")
	if _, err := svc.PresignPut("", "image/jpeg", 10, 5<<20, time.Minute); err == nil {
		t.Fatal("expected an empty key error")
	}
	if _, err := svc.PresignPut("a.jpg", "text/html", 10, 5<<20, time.Minute); err == nil {
		t.Fatal("expected an unsupported content type error")
	}
	if _, err := svc.PresignPut("a.jpg", "image/jpeg", 0, 5<<20, time.Minute); err == nil {
		t.Fatal("expected a missing size error")
	}
	unconfigured := New("", "", "", "", "")
	if _, err := unconfigured.PresignPut("a.jpg", "image/jpeg", 10, 5<<20, time.Minute); err == nil {
		t.Fatal("expected a configuration error")
	}
}

func TestDeleteSignsARequestAndToleratesMissingObjects(t *testing.T) {
	var gotAuth, gotMethod, gotPath, gotHash, gotDate string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotAuth = r.Header.Get("Authorization")
		gotMethod = r.Method
		gotPath = r.URL.EscapedPath()
		gotHash = r.Header.Get("x-amz-content-sha256")
		gotDate = r.Header.Get("x-amz-date")
		w.WriteHeader(http.StatusNotFound)
	}))
	defer server.Close()

	svc := New("keyid", "appkey", "mybucket", "us-west-004", "")
	svc.scheme = "http"
	svc.endpoint = strings.TrimPrefix(server.URL, "http://")
	if err := svc.Delete(context.Background(), "avatars/u/1-photo.jpg"); err != nil {
		t.Fatalf("a missing object must count as deleted: %v", err)
	}
	if gotMethod != http.MethodDelete || gotPath != "/avatars/u/1-photo.jpg" {
		t.Fatalf("%s %s", gotMethod, gotPath)
	}
	if !strings.HasPrefix(gotAuth, "AWS4-HMAC-SHA256 Credential=keyid/") ||
		!strings.Contains(gotAuth, "SignedHeaders=host;x-amz-content-sha256;x-amz-date") {
		t.Fatalf("authorization = %q", gotAuth)
	}
	if len(gotHash) != 64 || len(gotDate) != 16 {
		t.Fatalf("hash = %q date = %q", gotHash, gotDate)
	}
}

func TestDeleteSurfacesUpstreamErrors(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusForbidden)
		_, _ = w.Write([]byte("<Error><Code>AccessDenied</Code></Error>"))
	}))
	defer server.Close()
	svc := New("keyid", "appkey", "mybucket", "us-west-004", "")
	svc.scheme = "http"
	svc.endpoint = strings.TrimPrefix(server.URL, "http://")
	err := svc.Delete(context.Background(), "vehicles/u/1.jpg")
	if err == nil || !strings.Contains(err.Error(), "403") || !strings.Contains(err.Error(), "AccessDenied") {
		t.Fatalf("err = %v", err)
	}
}

func TestDeleteWithoutConfigurationIsANoop(t *testing.T) {
	if err := New("", "", "", "", "").Delete(context.Background(), "vehicles/u/1.jpg"); err != nil {
		t.Fatalf("err = %v", err)
	}
}

func TestPresignPutRefusesOversizedFiles(t *testing.T) {
	svc := New("id", "secret", "bucket", "us-west-004", "")
	_, err := svc.PresignPut("vehicles/a/1.jpg", "image/jpeg", (5<<20)+1, 5<<20, time.Minute)
	if !errors.Is(err, ErrTooLarge) {
		t.Fatalf("err = %v, want ErrTooLarge", err)
	}
	// Exactly the cap is allowed.
	if _, err := svc.PresignPut("vehicles/a/1.jpg", "image/jpeg", 5<<20, 5<<20, time.Minute); err != nil {
		t.Fatalf("the limit itself must be accepted: %v", err)
	}
}

func TestPresignPutBindsTheLengthIntoTheSignature(t *testing.T) {
	svc := New("id", "secret", "bucket", "us-west-004", "")
	small, err := svc.PresignPut("vehicles/a/1.jpg", "image/jpeg", 1024, 5<<20, time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	large, err := svc.PresignPut("vehicles/a/1.jpg", "image/jpeg", 4096, 5<<20, time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	if small.URL == large.URL {
		t.Fatal("a different length must produce a different signature")
	}
	if !strings.Contains(small.URL, "X-Amz-SignedHeaders=content-length%3Bcontent-type%3Bhost") {
		t.Fatalf("length is not a signed header: %s", small.URL)
	}
}

func TestListFollowsContinuationTokens(t *testing.T) {
	var calls int
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		q := r.URL.Query()
		if q.Get("list-type") != "2" || q.Get("prefix") != "vehicles/" {
			t.Errorf("query = %s", r.URL.RawQuery)
		}
		if r.Header.Get("Authorization") == "" || r.Header.Get("x-amz-date") == "" {
			t.Error("list request is not signed")
		}
		if q.Get("continuation-token") == "" {
			_, _ = w.Write([]byte(`<ListBucketResult>
				<Contents><Key>vehicles/u/a.jpg</Key><Size>12</Size><LastModified>2026-12-01T10:00:00.000Z</LastModified></Contents>
				<IsTruncated>true</IsTruncated>
				<NextContinuationToken>page-two</NextContinuationToken>
			</ListBucketResult>`))
			return
		}
		if q.Get("continuation-token") != "page-two" {
			t.Errorf("token = %q", q.Get("continuation-token"))
		}
		_, _ = w.Write([]byte(`<ListBucketResult>
			<Contents><Key>vehicles/u/b.jpg</Key><Size>34</Size><LastModified>2026-12-02T10:00:00Z</LastModified></Contents>
			<IsTruncated>false</IsTruncated>
		</ListBucketResult>`))
	}))
	defer server.Close()

	svc := New("keyid", "appkey", "mybucket", "us-west-004", "")
	svc.scheme = "http"
	svc.endpoint = strings.TrimPrefix(server.URL, "http://")

	objects, err := svc.List(context.Background(), "vehicles/")
	if err != nil {
		t.Fatal(err)
	}
	if calls != 2 {
		t.Fatalf("calls = %d, want 2 pages", calls)
	}
	if len(objects) != 2 || objects[0].Key != "vehicles/u/a.jpg" || objects[1].Key != "vehicles/u/b.jpg" {
		t.Fatalf("objects = %+v", objects)
	}
	if objects[0].Size != 12 || objects[1].Size != 34 {
		t.Fatalf("sizes = %+v", objects)
	}
	if objects[1].LastModified.IsZero() {
		t.Fatalf("timestamp not parsed: %+v", objects[1])
	}
}

func TestListSurfacesBucketErrors(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusForbidden)
		_, _ = w.Write([]byte("<Error><Code>AccessDenied</Code></Error>"))
	}))
	defer server.Close()
	svc := New("keyid", "appkey", "mybucket", "us-west-004", "")
	svc.scheme = "http"
	svc.endpoint = strings.TrimPrefix(server.URL, "http://")
	_, err := svc.List(context.Background(), "vehicles/")
	if err == nil || !strings.Contains(err.Error(), "403") {
		t.Fatalf("err = %v", err)
	}
}
