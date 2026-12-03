package services

import "testing"

func TestCleanDraftKeepsOnlyValidValues(t *testing.T) {
	got := cleanDraft(ListingDraft{
		Make:         " Toyota ",
		Model:        "Prius",
		Year:         2011,
		Condition:    "USED",
		Fuel:         "hybrid",
		Transmission: "automatic",
		MileageKm:    -5,
		PriceRwf:     10_500_000,
		Location:     "",
	})

	if got.Make != "Toyota" || got.Model != "Prius" {
		t.Fatalf("make/model not cleaned: %+v", got)
	}
	if got.Fuel != "Hybrid" || got.Transmission != "Automatic" {
		t.Fatalf("fuel/transmission not canonical: %+v", got)
	}
	if got.Condition != "used" {
		t.Fatalf("condition = %q, want used", got.Condition)
	}
	if got.MileageKm != 0 {
		t.Fatalf("negative mileage should reset, got %d", got.MileageKm)
	}
	if got.Location != "Kigali" {
		t.Fatalf("location = %q, want Kigali", got.Location)
	}
	if got.Description == "" {
		t.Fatal("a short description must be generated when the advert has none")
	}
}

func TestCleanDraftDropsUnknownFields(t *testing.T) {
	got := cleanDraft(ListingDraft{
		Make:         "Toyota",
		Model:        "RAV4",
		Year:         1900,
		Condition:    "something",
		Fuel:         "Steam",
		Transmission: "CVT-ish",
		PriceRwf:     -1,
	})

	if got.Year != 0 {
		t.Fatalf("out-of-range year should clear, got %d", got.Year)
	}
	if got.Condition != "used" {
		t.Fatalf("unknown condition should default to used, got %q", got.Condition)
	}
	if got.Fuel != "" || got.Transmission != "" {
		t.Fatalf("unknown fuel/transmission should be empty, got %+v", got)
	}
	if got.PriceRwf != 0 {
		t.Fatalf("negative price should clear, got %d", got.PriceRwf)
	}
}
