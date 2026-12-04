package services

import (
	"context"
	"net/url"
	"strings"

	"go.mongodb.org/mongo-driver/mongo"

	"github.com/kigalicarstrader/backend/internal/models"
	"github.com/kigalicarstrader/backend/internal/utils"
)

// DefaultSiteSettings keeps the site working before the administrator saves
// anything: the numbers and profiles the marketplace already advertises.
func DefaultSiteSettings() models.SiteSettings {
	return models.SiteSettings{
		Contacts: []models.ContactNumber{{Label: "Sales", Phone: "+250780439778"}},
		WhatsApp: "+250780439778",
		Socials: models.SocialLinks{
			Facebook:  "https://www.facebook.com/share/1Fgf7RJRbX/",
			Instagram: "https://www.instagram.com/kigalicarstrade",
			TikTok:    "https://vm.tiktok.com/ZS95FB3uwq3WW-QxtXC/",
			X:         "https://x.com/kigalicarstrader",
			Telegram:  "https://t.me/+250732852094",
		},
	}
}

// SiteSettings returns what the admin saved, falling back to the defaults until
// the document exists.
func (s *Service) SiteSettings(ctx context.Context) (*models.SiteSettings, error) {
	saved, err := s.Store.SiteSettings(ctx)
	if err == mongo.ErrNoDocuments {
		def := DefaultSiteSettings()
		return &def, nil
	}
	if err != nil {
		return nil, err
	}
	return saved, nil
}

// UpdateSiteSettings validates and stores the contact numbers and social links.
// An empty social value is allowed and hides that channel.
func (s *Service) UpdateSiteSettings(ctx context.Context, in models.SiteSettings) (*models.SiteSettings, error) {
	if len(in.Contacts) == 0 || len(in.Contacts) > 6 {
		return nil, ErrInvalid
	}

	contacts := make([]models.ContactNumber, 0, len(in.Contacts))
	seen := make(map[string]bool, len(in.Contacts))
	for _, c := range in.Contacts {
		phone := utils.NormalizePhone(c.Phone)
		if phone == "" || seen[phone] {
			return nil, ErrInvalid
		}
		seen[phone] = true
		label := strings.TrimSpace(c.Label)
		if label == "" {
			label = "Support"
		}
		if len([]rune(label)) > 40 {
			return nil, ErrInvalid
		}
		contacts = append(contacts, models.ContactNumber{Label: label, Phone: phone})
	}

	// The WhatsApp number is separate from the call list; when it is left empty
	// the first contact number is used for chat too.
	whatsapp := contacts[0].Phone
	if strings.TrimSpace(in.WhatsApp) != "" {
		whatsapp = utils.NormalizePhone(in.WhatsApp)
		if whatsapp == "" {
			return nil, ErrInvalid
		}
	}

	socials, err := cleanSocials(in.Socials)
	if err != nil {
		return nil, err
	}

	return s.Store.SaveSiteSettings(ctx, models.SiteSettings{Contacts: contacts, WhatsApp: whatsapp, Socials: socials})
}

func cleanSocials(in models.SocialLinks) (models.SocialLinks, error) {
	pairs := []struct {
		dst  *string
		raw  string
		name string
	}{
		{&in.Facebook, in.Facebook, "facebook"},
		{&in.Instagram, in.Instagram, "instagram"},
		{&in.TikTok, in.TikTok, "tiktok"},
		{&in.X, in.X, "x"},
		{&in.Telegram, in.Telegram, "telegram"},
	}
	for _, p := range pairs {
		value := strings.TrimSpace(p.raw)
		if value == "" {
			continue
		}
		if len(value) > 300 {
			return models.SocialLinks{}, ErrInvalid
		}
		parsed, err := url.Parse(value)
		if err != nil || parsed.Host == "" || (parsed.Scheme != "https" && parsed.Scheme != "http") {
			return models.SocialLinks{}, ErrInvalid
		}
		*p.dst = value
	}
	return in, nil
}
