package models

import (
	"testing"

	"go.mongodb.org/mongo-driver/bson/primitive"
)

func sampleUser() *User {
	return &User{
		ID:       primitive.NewObjectID(),
		Name:     "Jean Claude",
		Phone:    "+250788123456",
		Email:    "seller@example.com",
		Role:     RoleUser,
		Verified: true,
	}
}

func TestToPublicListingHidesEmail(t *testing.T) {
	p := sampleUser().ToPublicListing()
	if p.Email != "" {
		t.Fatalf("public listing profile leaked email %q", p.Email)
	}
	if p.Phone != "+250788123456" {
		t.Fatalf("public listing profile should keep the contact phone, got %q", p.Phone)
	}
}

func TestToPublicKeepsEmailForTheOwner(t *testing.T) {
	if p := sampleUser().ToPublic(true); p.Email != "seller@example.com" {
		t.Fatalf("own profile lost its email: %q", p.Email)
	}
}
