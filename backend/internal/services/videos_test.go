package services

import "testing"

func TestCleanVideoLink(t *testing.T) {
	cases := []struct {
		raw      string
		platform string
		wantErr  bool
	}{
		{raw: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", platform: "youtube"},
		{raw: "youtu.be/dQw4w9WgXcQ", platform: "youtube"},
		{raw: "https://www.tiktok.com/@user/video/7321234567890123456", platform: "tiktok"},
		{raw: "https://www.instagram.com/reel/CxAbCdEfGhI/", platform: "instagram"},
		{raw: "https://www.facebook.com/watch/?v=123", platform: "facebook"},
		{raw: "https://vimeo.com/76979871", platform: "vimeo"},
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
		{platform: "youtube", link: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", want: true},
		{platform: "youtube", link: "https://youtu.be/dQw4w9WgXcQ", want: true},
		{platform: "tiktok", link: "https://www.tiktok.com/@user/video/7321234567890123456", want: true},
		{platform: "tiktok", link: "https://vm.tiktok.com/ZMabc123/", want: false},
		{platform: "instagram", link: "https://www.instagram.com/reel/CxAbCdEfGhI/", want: true},
		{platform: "instagram", link: "https://www.instagram.com/share/BAabc123/", want: false},
		{platform: "vimeo", link: "https://vimeo.com/76979871", want: true},
		{platform: "x", link: "https://x.com/user/status/123", want: false},
	}
	for _, tc := range cases {
		if got := videoPlayable(tc.platform, tc.link); got != tc.want {
			t.Fatalf("videoPlayable(%q, %q) = %v, want %v", tc.platform, tc.link, got, tc.want)
		}
	}
}
