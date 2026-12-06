package models

import "time"

// ContactNumber is one phone number visitors can call or message on WhatsApp.
// The administrator manages the list from the admin dashboard.
type ContactNumber struct {
	Label string `json:"label" bson:"label"`
	// Phone is stored in E.164 form, e.g. +250780439778.
	Phone string `json:"phone" bson:"phone"`
}

// SocialLinks are the marketplace's public profiles. An empty value hides that
// channel on the contact page.
type SocialLinks struct {
	Facebook  string `json:"facebook" bson:"facebook"`
	Instagram string `json:"instagram" bson:"instagram"`
	TikTok    string `json:"tiktok" bson:"tiktok"`
	X         string `json:"x" bson:"x"`
	Telegram  string `json:"telegram" bson:"telegram"`
}

// SiteSettings is the single document the admin edits for the whole site.
type SiteSettings struct {
	ID string `json:"-" bson:"_id"`
	// Contacts are the numbers visitors can call.
	Contacts []ContactNumber `json:"contacts" bson:"contacts"`
	// WhatsApp is the number chat buttons open; empty falls back to the first
	// contact number.
	WhatsApp string      `json:"whatsapp" bson:"whatsapp"`
	Socials  SocialLinks `json:"socials" bson:"socials"`
	// StoryMusic are the audio links the photo story can play. One is picked at
	// random each time a visitor opens it, so the same track is not repeated.
	StoryMusic []string  `json:"storyMusic" bson:"storyMusic"`
	UpdatedAt  time.Time `json:"updatedAt" bson:"updatedAt"`
}
