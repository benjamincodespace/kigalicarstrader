package config

import (
	"testing"
	"time"
)

func TestEnvHoursTreatsBareNumbersAsHours(t *testing.T) {
	tests := []struct {
		name string
		env  string
		want time.Duration
	}{
		{name: "documented week", env: "168", want: 168 * time.Hour},
		{name: "one day", env: "24", want: 24 * time.Hour},
		{name: "duration string", env: "48h", want: 48 * time.Hour},
		{name: "invalid falls back", env: "soon", want: 24 * time.Hour},
		{name: "zero falls back", env: "0", want: 24 * time.Hour},
		{name: "empty falls back", env: "", want: 24 * time.Hour},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Setenv("TEST_TTL_HOURS", tt.env)
			if got := envHours("TEST_TTL_HOURS", 24*time.Hour); got != tt.want {
				t.Fatalf("envHours(%q) = %v, want %v", tt.env, got, tt.want)
			}
		})
	}
}
