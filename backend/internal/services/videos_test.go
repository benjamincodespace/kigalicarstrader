package services

import "testing"

func TestCleanVideoLink(t *testing.T) {
	cases := []struct {
		raw      string
		platform string
		wantErr  bool
	}{
		{raw: "https://www.instagram.com/reel/CxAbCdEfGhI/", platform: "instagram"},
		{raw: "instagram.com/p/CxAbCdEfGhI/", platform: "instagram"},
		// Only Instagram is accepted now.
		{raw: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", wantErr: true},
		{raw: "https://www.tiktok.com/@user/video/7321234567890123456", wantErr: true},
		{raw: "https://www.facebook.com/watch/?v=123", wantErr: true},
		{raw: "https://vimeo.com/76979871", wantErr: true},
		{raw: "https://example.com/video", wantErr: true},
		{raw: "", wantErr: true},
	}
	for _, tc := range cases {
		_, platform, err := cleanVideoLink(tc.raw)
		if tc.wantErr {
			if err == nil {
				t.Fatalf("cleanVideoLink(%q) = %q, want an error", tc.raw, platform)
			}
			continue
		}
		if err != nil {
			t.Fatalf("cleanVideoLink(%q) error: %v", tc.raw, err)
		}
		if platform != tc.platform {
			t.Fatalf("cleanVideoLink(%q) platform = %q, want %q", tc.raw, platform, tc.platform)
		}
	}
}

func TestVideoPlayable(t *testing.T) {
	cases := []struct {
		platform string
		link     string
		want     bool
	}{
		{platform: "instagram", link: "https://www.instagram.com/reel/CxAbCdEfGhI/", want: true},
		{platform: "instagram", link: "https://www.instagram.com/p/CxAbCdEfGhI/", want: true},
		{platform: "instagram", link: "https://www.instagram.com/share/BAabc123/", want: false},
	}
	for _, tc := range cases {
		if got := videoPlayable(tc.platform, tc.link); got != tc.want {
			t.Fatalf("videoPlayable(%q, %q) = %v, want %v", tc.platform, tc.link, got, tc.want)
		}
	}
}
