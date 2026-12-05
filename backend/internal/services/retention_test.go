package services

import (
	"testing"
	"time"
)

func TestExpiredListingCutoff(t *testing.T) {
	now := time.Date(2026, 12, 5, 9, 30, 0, 0, time.UTC)

	got := ExpiredListingCutoff(now)
	want := now.Add(-30 * 24 * time.Hour)
	if !got.Equal(want) {
		t.Fatalf("cutoff = %s, want %s", got, want)
	}
	if ExpiredListingGrace != 30*24*time.Hour {
		t.Fatalf("grace = %s, want 720h", ExpiredListingGrace)
	}

	// A listing that expired yesterday must survive; one that expired 31 days ago
	// is past the cutoff and eligible for removal.
	yesterday := now.Add(-24 * time.Hour)
	longAgo := now.Add(-31 * 24 * time.Hour)
	if yesterday.Before(got) {
		t.Error("a listing that expired yesterday would be deleted")
	}
	if !longAgo.Before(got) {
		t.Error("a listing that expired 31 days ago would be kept")
	}
}

func TestExpiredListingCutoffUsesUTC(t *testing.T) {
	zone := time.FixedZone("CAT", 2*60*60)
	local := time.Date(2026, 12, 5, 11, 0, 0, 0, zone)

	got := ExpiredListingCutoff(local)
	if got.Location() != time.UTC {
		t.Fatalf("cutoff location = %s, want UTC", got.Location())
	}
	if !got.Equal(local.Add(-30 * 24 * time.Hour)) {
		t.Fatalf("cutoff = %s, want %s", got, local.Add(-30*24*time.Hour))
	}
}
