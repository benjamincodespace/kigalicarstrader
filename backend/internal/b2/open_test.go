package b2

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// The media route serves photos with Open, so it must GET the key with a
// signature and hand the bytes back, and report a missing object as ErrNotFound
// instead of leaking the bucket's XML error.
func TestOpenStreamsTheObject(t *testing.T) {
	var gotMethod, gotPath, gotAuth string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotMethod = r.Method
		gotPath = r.URL.Path
		gotAuth = r.Header.Get("Authorization")
		w.Header().Set("Content-Length", "5")
		_, _ = w.Write([]byte("bytes"))
	}))
	defer srv.Close()

	svc := New("key-id", "app-key", "bucket", "eu-central-003", "")
	svc.scheme = "http"
	svc.endpoint = strings.TrimPrefix(srv.URL, "http://")

	body, size, err := svc.Open(context.Background(), "/vehicles/abc/1-a.png")
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer body.Close()

	data, err := io.ReadAll(body)
	if err != nil {
		t.Fatalf("read body: %v", err)
	}
	if gotMethod != http.MethodGet {
		t.Fatalf("method = %s, want GET", gotMethod)
	}
	if gotPath != "/vehicles/abc/1-a.png" {
		t.Fatalf("path = %s", gotPath)
	}
	if !strings.HasPrefix(gotAuth, "AWS4-HMAC-SHA256 Credential=key-id/") {
		t.Fatalf("authorization = %q", gotAuth)
	}
	if string(data) != "bytes" || size != 5 {
		t.Fatalf("body = %q size = %d", data, size)
	}
}

func TestOpenReportsAMissingObject(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNotFound)
	}))
	defer srv.Close()

	svc := New("key-id", "app-key", "bucket", "eu-central-003", "")
	svc.scheme = "http"
	svc.endpoint = strings.TrimPrefix(srv.URL, "http://")

	if _, _, err := svc.Open(context.Background(), "vehicles/abc/gone.png"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("err = %v, want ErrNotFound", err)
	}
}
