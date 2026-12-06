package services

import (
	"strings"
	"testing"

	"github.com/kigalicarstrader/backend/internal/models"
)

func TestValidImageURL(t *testing.T) {
	tests := []struct {
		name string
		url  string
		want bool
	}{
		{name: "cloudinary", url: "https://res.cloudinary.com/demo/image/upload/car.jpg", want: true},
		{name: "seeded relative path", url: "/images/rav4-white.jpg", want: true},
		{name: "empty", url: "", want: false},
		{name: "blank", url: "   ", want: false},
		{name: "protocol relative", url: "//evil.example/car.jpg", want: false},
		{name: "javascript scheme", url: "javascript:alert(1)", want: false},
		{name: "http not https", url: "http://res.cloudinary.com/car.jpg", want: false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := validImageURL(tt.url); got != tt.want {
				t.Fatalf("validImageURL(%q) = %v, want %v", tt.url, got, tt.want)
			}
		})
	}
}

// Seed listings store site-relative images, and editing one re-submits those
// images. That update must validate.
func TestVehicleInputAcceptsSeedImages(t *testing.T) {
	in := VehicleInput{
		Make: "Toyota", Model: "RAV4", Year: 2024, PriceRwf: 40_000_000, Condition: "new",
		Images: []models.Image{{URL: "/images/rav4-white.jpg"}, {URL: "/images/rav4-rear.jpg"}},
	}
	if err := in.validate(); err != nil {
		t.Fatalf("validate() = %v, want nil", err)
	}
}

func TestVehicleInputRejectsUnsafeImage(t *testing.T) {
	in := VehicleInput{
		Make: "Toyota", Model: "RAV4", Year: 2024, PriceRwf: 40_000_000, Condition: "new",
		Images: []models.Image{{URL: "javascript:alert(1)"}},
	}
	if err := in.validate(); err != ErrInvalid {
		t.Fatalf("validate() = %v, want ErrInvalid", err)
	}
}

// A listing may be published without a year or a price: both are optional and
// the marketplace shows "Price on request" for the latter.
func TestVehicleInputOptionalYearAndPrice(t *testing.T) {
	base := func() VehicleInput {
		return VehicleInput{
			Make: "Toyota", Model: "RAV4", Year: 0, PriceRwf: 0, Condition: "used",
			Images: []models.Image{{URL: "/images/rav4-white.jpg"}},
		}
	}

	minimal := base()
	if err := minimal.validate(); err != nil {
		t.Fatalf("year and price should be optional, got %v", err)
	}

	priced := base()
	priced.Year = 2021
	priced.PriceRwf = 12_000_000
	if err := priced.validate(); err != nil {
		t.Fatalf("complete listing rejected: %v", err)
	}

	badYear := base()
	badYear.Year = 1900
	if err := badYear.validate(); err != ErrInvalid {
		t.Fatalf("out-of-range year should be invalid, got %v", err)
	}

	negative := base()
	negative.PriceRwf = -1
	if err := negative.validate(); err != ErrInvalid {
		t.Fatalf("negative price should be invalid, got %v", err)
	}
}

// A listing can be published from photos alone: every detail is optional, but
// one photo is required, since a listing with none shows an empty card.
func TestVehicleInputPhotosOnly(t *testing.T) {
	// The add-a-car screen always sends the used/new toggle, defaulting to used.
	photosOnly := VehicleInput{Condition: "used", Images: []models.Image{{URL: "/images/rav4-white.jpg"}}}
	if err := photosOnly.validate(); err != nil {
		t.Fatalf("photos-only listing should validate, got %v", err)
	}

	nothing := VehicleInput{}
	if err := nothing.validate(); err != ErrInvalid {
		t.Fatalf("listing without a photo should be invalid, got %v", err)
	}
}

// The brand and model fields are free text, and the collection schema allows 60
// characters. A longer value must be refused here with a validation error rather
// than reaching MongoDB, which answered with a bare 500.
func TestVehicleInputRejectsOverlongBrand(t *testing.T) {
	base := func() VehicleInput {
		return VehicleInput{Condition: "used", Images: []models.Image{{URL: "/images/rav4-white.jpg"}}}
	}

	for _, tc := range []struct {
		name string
		edit func(*VehicleInput)
	}{
		{"brand", func(in *VehicleInput) { in.Make = strings.Repeat("a", 61) }},
		{"model", func(in *VehicleInput) { in.Model = strings.Repeat("b", 61) }},
	} {
		in := base()
		tc.edit(&in)
		if err := in.validate(); err != ErrInvalid {
			t.Errorf("61-character %s should be invalid, got %v", tc.name, err)
		}
	}

	atLimit := base()
	atLimit.Make = strings.Repeat("a", 60)
	atLimit.Model = strings.Repeat("b", 60)
	if err := atLimit.validate(); err != nil {
		t.Fatalf("a brand and model of exactly 60 characters should validate, got %v", err)
	}
}

func TestRemovedImageIDsFindsOnlyTheDroppedPhotos(t *testing.T) {
	previous := []models.Image{
		{URL: "https://cdn/a.jpg", PublicID: "vehicles/u/a.jpg"},
		{URL: "https://cdn/b.jpg", PublicID: "vehicles/u/b.jpg"},
		{URL: "https://cdn/c.jpg", PublicID: "vehicles/u/c.jpg"},
	}
	// b was removed, a and c were kept and reordered.
	next := []models.Image{
		{URL: "https://cdn/c.jpg", PublicID: "vehicles/u/c.jpg"},
		{URL: "https://cdn/a.jpg", PublicID: "vehicles/u/a.jpg"},
	}
	got := removedImageIDs(previous, next)
	if len(got) != 1 || got[0] != "vehicles/u/b.jpg" {
		t.Fatalf("removed = %v", got)
	}
}

func TestRemovedImageIDsHandlesEveryEdge(t *testing.T) {
	cases := []struct {
		name     string
		previous []models.Image
		next     []models.Image
		want     int
	}{
		{"nothing before", nil, []models.Image{{PublicID: "vehicles/u/a.jpg"}}, 0},
		{"nothing removed", []models.Image{{PublicID: "vehicles/u/a.jpg"}}, []models.Image{{PublicID: "vehicles/u/a.jpg"}}, 0},
		{"all removed", []models.Image{{PublicID: "vehicles/u/a.jpg"}, {PublicID: "vehicles/u/b.jpg"}}, nil, 2},
		{"empty ids ignored", []models.Image{{URL: "/images/local.jpg"}}, nil, 0},
		{"duplicate id deleted once", []models.Image{{PublicID: "vehicles/u/a.jpg"}, {PublicID: "vehicles/u/a.jpg"}}, nil, 1},
	}
	for _, tc := range cases {
		if got := removedImageIDs(tc.previous, tc.next); len(got) != tc.want {
			t.Errorf("%s: removed = %v, want %d", tc.name, got, tc.want)
		}
	}
}
