package models

import (
	"time"

	"go.mongodb.org/mongo-driver/bson/primitive"
)

// Video is a link to a video hosted elsewhere — YouTube, TikTok, Instagram,
// Facebook, X or Vimeo. Only the link is stored; the marketplace never keeps
// the video file itself.
type Video struct {
	ID        primitive.ObjectID `json:"id" bson:"_id,omitempty"`
	Title       string `json:"title" bson:"title"`
	URL         string `json:"url" bson:"url"`
	PlaybackURL string `json:"playbackUrl" bson:"playbackUrl"`
	Platform    string `json:"platform" bson:"platform"`
	AddedBy   primitive.ObjectID `json:"-" bson:"addedBy,omitempty"`
	CreatedAt time.Time          `json:"createdAt" bson:"createdAt"`
}
