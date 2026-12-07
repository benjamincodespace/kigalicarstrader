package main

import "testing"

// The four addresses a listing photo can carry, plus the shapes that must be
// left alone: rewriting a Cloudinary or demo photo would point a live listing at
// an object the bucket does not have.
func TestConverterRewrite(t *testing.T) {
	conv := converter{
		bucket:     "kigalicarstrader",
		publicBase: "https://cdn.kigalicarstrader.com",
	}

	cases := []struct {
		name string
		in   string
		want string
		ok   bool
	}{
		{
			name: "path-style s3 host",
			in:   "https://s3.us-west-004.backblazeb2.com/kigalicarstrader/vehicles/abc/1-a.jpg",
			want: "/api/v1/media/vehicles/abc/1-a.jpg",
			ok:   true,
		},
		{
			name: "virtual hosted s3 host",
			in:   "https://kigalicarstrader.s3.eu-central-003.backblazeb2.com/vehicles/abc/2-b.png",
			want: "/api/v1/media/vehicles/abc/2-b.png",
			ok:   true,
		},
		{
			name: "friendly download host",
			in:   "https://f001.backblazeb2.com/file/kigalicarstrader/announcements/abc/3-c.webp",
			want: "/api/v1/media/announcements/abc/3-c.webp",
			ok:   true,
		},
		{
			name: "configured cdn base",
			in:   "https://cdn.kigalicarstrader.com/avatars/abc/4-d.jpg",
			want: "/api/v1/media/avatars/abc/4-d.jpg",
			ok:   true,
		},
		{
			name: "escaped key is decoded",
			in:   "https://kigalicarstrader.s3.us-west-004.backblazeb2.com/vehicles/a%20b/5-e.jpg",
			want: "/api/v1/media/vehicles/a b/5-e.jpg",
			ok:   true,
		},
		{
			name: "already relative",
			in:   "/api/v1/media/vehicles/abc/1-a.jpg?v=2",
			ok:   false,
		},
		{
			name: "cloudinary legacy asset",
			in:   "https://res.cloudinary.com/demo/image/upload/v1/vehicles/abc/1-a.jpg",
			ok:   false,
		},
		{
			name: "seeded demo photo",
			in:   "/images/rav4-white.jpg",
			ok:   false,
		},
		{
			name: "another bucket",
			in:   "https://someoneelse.s3.us-west-004.backblazeb2.com/vehicles/abc/1-a.jpg",
			ok:   false,
		},
		{
			name: "same path on a foreign host",
			in:   "https://evil.example.com/vehicles/abc/1-a.jpg",
			ok:   false,
		},
		{
			name: "a bucket path outside the folders the upload route makes",
			in:   "https://kigalicarstrader.s3.us-west-004.backblazeb2.com/diagnostics/probe.png",
			ok:   false,
		},
		{
			name: "not an image",
			in:   "https://kigalicarstrader.s3.us-west-004.backblazeb2.com/vehicles/abc/notes.txt",
			ok:   false,
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, ok := conv.rewrite(tc.in)
			if ok != tc.ok {
				t.Fatalf("rewrite(%q) ok = %v, want %v", tc.in, ok, tc.ok)
			}
			if got != tc.want {
				t.Fatalf("rewrite(%q) = %q, want %q", tc.in, got, tc.want)
			}
		})
	}
}

// A deployment whose public address is the bucket's own S3 host still has to
// recognise the friendly download host, because photos can outlive a change of
// B2_PUBLIC_URL.
func TestConverterWithoutConfiguredBase(t *testing.T) {
	conv := converter{bucket: "kigalicarstrader"}
	got, ok := conv.rewrite("https://f004.backblazeb2.com/file/kigalicarstrader/vehicles/a/1.jpg")
	if !ok || got != "/api/v1/media/vehicles/a/1.jpg" {
		t.Fatalf("rewrite = %q, %v", got, ok)
	}
}
