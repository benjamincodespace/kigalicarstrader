package services

import (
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
		return VehicleInput{Make: "Toyota", Model: "RAV4", Year: 0, PriceRwf: 0, Condition: "used"}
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
