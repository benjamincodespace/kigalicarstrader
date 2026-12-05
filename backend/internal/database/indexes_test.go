package database

import (
	"testing"
	"time"
)

func TestIndexSpecsKeepExpiringHistoryBounded(t *testing.T) {
	want := map[string]time.Duration{
		"ttl_view_created":            180 * 24 * time.Hour,
		"ttl_contact_created":         365 * 24 * time.Hour,
		"ttl_notification_created":    90 * 24 * time.Hour,
		"ttl_device_favorite_created": 180 * 24 * time.Hour,
	}

	seen := map[string]indexSpec{}
	for _, spec := range indexSpecs() {
		seen[spec.name] = spec
	}

	for name, ttl := range want {
		spec, ok := seen[name]
		if !ok {
			t.Fatalf("missing index spec %q", name)
		}
		if spec.ttl != ttl {
			t.Errorf("%s: ttl = %s, want %s", name, spec.ttl, ttl)
		}
		if len(spec.keys) != 1 || spec.keys[0].Key != "createdAt" {
			t.Errorf("%s: a TTL index must expire on createdAt, keys = %v", name, spec.keys)
		}
		if spec.unique {
			t.Errorf("%s: a TTL index must not be unique", name)
		}
	}

	// The new-listing fan-out looks users up by this preference.
	pref, ok := seen["pref_new_listings"]
	if !ok {
		t.Fatal("missing index on users.notificationPreferences.newListings")
	}
	if len(pref.keys) != 1 || pref.keys[0].Key != "notificationPreferences.newListings" {
		t.Errorf("pref_new_listings keys = %v", pref.keys)
	}
	if pref.ttl != 0 {
		t.Errorf("pref_new_listings must not expire documents, ttl = %s", pref.ttl)
	}
}

func TestIndexOptionsApplyTTL(t *testing.T) {
	expiring := indexSpec{collection: "notifications", keys: nil, name: "ttl_x", ttl: 90 * 24 * time.Hour}
	opts := expiring.options()
	if opts.ExpireAfterSeconds == nil {
		t.Fatal("ttl spec produced no expireAfterSeconds")
	}
	if got, want := *opts.ExpireAfterSeconds, int32(90*24*60*60); got != want {
		t.Errorf("expireAfterSeconds = %d, want %d", got, want)
	}
	if opts.Name == nil || *opts.Name != "ttl_x" {
		t.Errorf("name = %v, want ttl_x", opts.Name)
	}

	plain := indexSpec{collection: "vehicles", name: "status_created", unique: true}
	popts := plain.options()
	if popts.ExpireAfterSeconds != nil {
		t.Errorf("plain index must not expire documents, got %d", *popts.ExpireAfterSeconds)
	}
	if popts.Unique == nil || !*popts.Unique {
		t.Error("unique flag was lost")
	}
}
