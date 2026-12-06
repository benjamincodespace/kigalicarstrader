package models

import (
	"time"

	"go.mongodb.org/mongo-driver/bson/primitive"
)

// Announcement is a short update the administrator posts to the site: text on
// its own, or text with one photo. It reads like a social post, so it keeps a
// copy of the author's name and avatar at the time it was written.
type Announcement struct {
	ID       primitive.ObjectID `json:"id" bson:"_id,omitempty"`
	Text     string             `json:"text" bson:"text"`
	ImageURL string             `json:"imageUrl,omitempty" bson:"imageUrl,omitempty"`
	// ImagePublicID is the stored object's key, kept so deleting the post can
	// delete its photo. It is never sent to the browser.
	ImagePublicID   string    `json:"-" bson:"imagePublicId,omitempty"`
	AuthorName      string    `json:"authorName" bson:"authorName"`
	AuthorAvatarURL string    `json:"authorAvatarUrl,omitempty" bson:"authorAvatarUrl,omitempty"`
	CreatedAt       time.Time `json:"createdAt" bson:"createdAt"`
}
