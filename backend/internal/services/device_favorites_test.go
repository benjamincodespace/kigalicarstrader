package services

import (
	"encoding/json"
	"errors"
	"testing"
)

func TestValidDeviceID(t *testing.T) {
	good := []string{
		"8f14e45f-ceea-467f-a1b6-1c0f2b5f9b0a",
		"00000000-0000-4000-8000-000000000000",
	}
	for _, id := range good {
		if !ValidDeviceID(id) {
			t.Errorf("ValidDeviceID(%q) = false, want true", id)
		}
	}
	bad := []string{
		"",
		"not-a-uuid",
		"8F14E45F-CEEA-467F-A1B6-1C0F2B5F9B0A",
		"8f14e45f-ceea-467f-a1b6-1c0f2b5f9b0",
		"8f14e45f_ceea_467f_a1b6_1c0f2b5f9b0a",
		"8f14e45f-ceea-467f-a1b6-1c0f2b5f9b0az",
	}
	for _, id := range bad {
		if ValidDeviceID(id) {
			t.Errorf("ValidDeviceID(%q) = true, want false", id)
		}
	}
}

func TestNormalizeFavoriteVehicle(t *testing.T) {
	card := `{
		"id":"64b7f0c2e1a2b3c4d5e6f708",
		"make":"Toyota","model":"RAV4","year":2019,"priceRwf":18500000,
		"images":[{"url":"https://cdn/a.jpg","publicId":"vehicles/u/a.jpg"}],
		"condition":"used","description":"Clean"
	}`
	vehicleJSON, vehicleID, err := normalizeFavoriteVehicle(json.RawMessage(card))
	if err != nil {
		t.Fatal(err)
	}
	if vehicleID != "64b7f0c2e1a2b3c4d5e6f708" {
		t.Fatalf("id = %q", vehicleID)
	}
	var back map[string]any
	if err := json.Unmarshal([]byte(vehicleJSON), &back); err != nil {
		t.Fatalf("stored snapshot is not JSON: %v", err)
	}
	// The whole card must survive, not just the checked fields.
	if back["description"] != "Clean" || back["make"] != "Toyota" {
		t.Fatalf("snapshot lost fields: %v", back)
	}
	if year, ok := back["year"].(float64); !ok || year != 2019 {
		t.Fatalf("year = %v", back["year"])
	}
}

func TestNormalizeFavoriteVehicleRejectsBadCards(t *testing.T) {
	cases := map[string]string{
		"empty":            ``,
		"no id":            `{"make":"A","model":"B","year":2019,"priceRwf":1,"images":[]}`,
		"blank make":       `{"id":"x","make":"  ","model":"B","year":2019,"priceRwf":1,"images":[]}`,
		"year is a string": `{"id":"x","make":"A","model":"B","year":"2019","priceRwf":1,"images":[]}`,
		"price missing":    `{"id":"x","make":"A","model":"B","year":2019,"images":[]}`,
		"images not list":  `{"id":"x","make":"A","model":"B","year":2019,"priceRwf":1,"images":"none"}`,
		"not an object":    `[]`,
	}
	for name, card := range cases {
		if _, _, err := normalizeFavoriteVehicle(json.RawMessage(card)); !errors.Is(err, ErrFavoriteVehicle) {
			t.Errorf("%s: err = %v, want ErrFavoriteVehicle", name, err)
		}
	}
}

// An invalid cookie id must never reach the store: these calls would panic on a
// nil store if validation let them through.
func TestDeviceFavoritesIgnoreBadIdsBeforeStorage(t *testing.T) {
	svc := &Service{}
	if list, err := svc.ListDeviceFavorites(t.Context(), "bad-id"); err != nil || len(list) != 0 {
		t.Fatalf("list = %v, %v", list, err)
	}
	if err := svc.SaveDeviceFavorite(t.Context(), "bad-id", json.RawMessage(`{}`)); !errors.Is(err, ErrFavoriteVehicle) {
		t.Fatalf("save err = %v", err)
	}
	if removed, err := svc.RemoveDeviceFavorite(t.Context(), "bad-id", "x"); err != nil || removed {
		t.Fatalf("remove = %v, %v", removed, err)
	}
}
