package b2

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// Put is what the relayed upload route uses, so it must send the bytes to the
// object key with a SigV4 signature and the image's content type.
func TestPutWritesTheObjectWithASignedRequest(t *testing.T) {
	var (
		gotMethod      string
		gotPath        string
		gotType        string
		gotAuth        string
		gotBody        []byte
		gotContentHash string
	)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotMethod = r.Method
		gotPath = r.URL.Path
		gotType = r.Header.Get("Content-Type")
		gotAuth = r.Header.Get("Authorization")
		gotContentHash = r.Header.Get("x-amz-content-sha256")
		gotBody, _ = io.ReadAll(r.Body)
		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()

	host := strings.TrimPrefix(srv.URL, "http://")
	svc := New("key-id", "app-key", "bucket", "eu-central-003", "")
	// Point the service at the test server instead of the real B2 endpoint.
	svc.scheme = "http"
	svc.endpoint = host

	payload := []byte("fake png bytes")
	if err := svc.Put(context.Background(), "/vehicles/abc/1-a.png", "image/png", payload); err != nil {
		t.Fatalf("Put: %v", err)
	}
	if gotMethod != http.MethodPut {
		t.Fatalf("method = %s, want PUT", gotMethod)
	}
	if gotPath != "/vehicles/abc/1-a.png" {
		t.Fatalf("path = %s", gotPath)
	}
	if gotType != "image/png" {
		t.Fatalf("content-type = %q, want image/png", gotType)
	}
	if !strings.HasPrefix(gotAuth, "AWS4-HMAC-SHA256 Credential=key-id/") {
		t.Fatalf("authorization = %q", gotAuth)
	}
	if len(gotContentHash) != 64 {
		t.Fatalf("x-amz-content-sha256 = %q, want a hex digest", gotContentHash)
	}
	if string(gotBody) != string(payload) {
		t.Fatalf("body = %q, want %q", gotBody, payload)
	}
}

func TestPutRejectsAnUnsupportedTypeWithoutCallingTheBucket(t *testing.T) {
	svc := New("key-id", "app-key", "bucket", "eu-central-003", "")
	if err := svc.Put(context.Background(), "vehicles/abc/1-a.txt", "text/plain", []byte("x")); err == nil {
		t.Fatal("expected an unsupported content type to be refused")
	}
	if err := svc.Put(context.Background(), "vehicles/abc/1-a.png", "image/png", nil); err == nil {
		t.Fatal("expected an empty body to be refused")
	}
}
