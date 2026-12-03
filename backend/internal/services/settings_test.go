package services

import (
	"context"
	"errors"
	"testing"

	"github.com/kigalicarstrader/backend/internal/config"
	"github.com/kigalicarstrader/backend/internal/models"
)

// These inputs are rejected before the store is touched, so no database is
// needed here.
func TestUpdateSiteSettingsValidation(t *testing.T) {
	svc := &Service{Cfg: &config.Config{}}

	tests := []struct {
		name string
		in   models.SiteSettings
		want error
	}{
		{
			name: "no contact number",
			in:   models.SiteSettings{Contacts: nil},
			want: ErrInvalid,
		},
		{
			name: "duplicate numbers",
			in: models.SiteSettings{Contacts: []models.ContactNumber{
				{Label: "Sales", Phone: "0780439778"},
				{Label: "Support", Phone: "+250780439778"},
			}},
			want: ErrInvalid,
		},
		{
			name: "unusable number",
			in: models.SiteSettings{Contacts: []models.ContactNumber{
				{Label: "Sales", Phone: "12"},
			}},
			want: ErrInvalid,
		},
		{
			name: "unusable whatsapp number",
			in: models.SiteSettings{
				Contacts: []models.ContactNumber{{Label: "Sales", Phone: "0780439778"}},
				WhatsApp: "abc",
			},
			want: ErrInvalid,
		},
		{
			name: "social link without a scheme",
			in: models.SiteSettings{
				Contacts: []models.ContactNumber{{Label: "Sales", Phone: "0780439778"}},
				Socials:  models.SocialLinks{Instagram: "instagram.com/kigalicarstrade"},
			},
			want: ErrInvalid,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if _, err := svc.UpdateSiteSettings(context.Background(), tt.in); !errors.Is(err, tt.want) {
				t.Fatalf("UpdateSiteSettings error = %v, want %v", err, tt.want)
			}
		})
	}
}

func TestDefaultSiteSettingsHasContact(t *testing.T) {
	def := DefaultSiteSettings()
	if len(def.Contacts) == 0 || def.Contacts[0].Phone == "" {
		t.Fatalf("default settings must include a contact number, got %+v", def.Contacts)
	}
	if def.WhatsApp == "" {
		t.Fatal("default settings must include a WhatsApp number")
	}
}
