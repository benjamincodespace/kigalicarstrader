package storageaudit

import (
	"testing"
	"time"

	"github.com/kigalicarstrader/backend/internal/b2"
)

var now = time.Date(2026, time.December, 5, 12, 0, 0, 0, time.UTC)

func TestFindKeepsReferencedAndFlagsTheRest(t *testing.T) {
	objects := []b2.Object{
		{Key: "vehicles/u/used.jpg", Size: 100, LastModified: now.Add(-48 * time.Hour)},
		{Key: "vehicles/u/dropped.jpg", Size: 200, LastModified: now.Add(-48 * time.Hour)},
	}
	referenced := map[string]struct{}{"vehicles/u/used.jpg": {}}

	orphans := Find(objects, referenced, now, 24*time.Hour)
	if len(orphans) != 1 || orphans[0].Key != "vehicles/u/dropped.jpg" {
		t.Fatalf("orphans = %+v", orphans)
	}
	if orphans[0].Size != 200 {
		t.Fatalf("size = %d", orphans[0].Size)
	}
}

func TestFindLeavesFreshUploadsAlone(t *testing.T) {
	// A photo uploaded while the seller is still filling the form has no
	// document yet; it must not be called garbage.
	objects := []b2.Object{
		{Key: "vehicles/u/brand-new.jpg", Size: 10, LastModified: now.Add(-2 * time.Minute)},
		{Key: "vehicles/u/no-date.jpg", Size: 10},
	}
	if orphans := Find(objects, nil, now, 24*time.Hour); len(orphans) != 0 {
		t.Fatalf("orphans = %+v", orphans)
	}
}

func TestFindWithoutMinAgeConsidersEverything(t *testing.T) {
	objects := []b2.Object{
		{Key: "vehicles/u/brand-new.jpg", Size: 10, LastModified: now},
		{Key: "vehicles/u/no-date.jpg", Size: 10},
	}
	if orphans := Find(objects, nil, now, 0); len(orphans) != 2 {
		t.Fatalf("orphans = %+v", orphans)
	}
}

func TestFindIgnoresEmptyKeysAndSorts(t *testing.T) {
	objects := []b2.Object{
		{Key: "vehicles/u/c.jpg", Size: 1, LastModified: now.Add(-72 * time.Hour)},
		{Key: "", Size: 1, LastModified: now.Add(-72 * time.Hour)},
		{Key: "avatars/u/a.jpg", Size: 1, LastModified: now.Add(-72 * time.Hour)},
	}
	orphans := Find(objects, nil, now, time.Hour)
	if len(orphans) != 2 {
		t.Fatalf("orphans = %+v", orphans)
	}
	if orphans[0].Key != "avatars/u/a.jpg" || orphans[1].Key != "vehicles/u/c.jpg" {
		t.Fatalf("not sorted: %+v", orphans)
	}
}

func TestTotalBytes(t *testing.T) {
	total := TotalBytes([]Orphan{{Size: 10}, {Size: 32}})
	if total != 42 {
		t.Fatalf("total = %d", total)
	}
}
