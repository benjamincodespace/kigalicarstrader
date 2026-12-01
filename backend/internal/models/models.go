package models

import (
	"time"

	"go.mongodb.org/mongo-driver/bson/primitive"
)

// Roles.
const (
	RoleUser  = "user"
	RoleAdmin = "admin"
)

// Vehicle lifecycle.
const (
	StatusActive  = "active"
	StatusSold    = "sold"
	StatusPending = "pending"
	StatusHidden  = "hidden"
)

// Image is a Cloudinary asset stored with its public id so it can be deleted.
type Image struct {
	URL      string `json:"url" bson:"url"`
	PublicID string `json:"publicId,omitempty" bson:"publicId,omitempty"`
}

type User struct {
	ID                          primitive.ObjectID      `json:"id" bson:"_id,omitempty"`
	Name                        string                  `json:"name" bson:"name"`
	Phone                       string                  `json:"phone" bson:"phone"`
	Email                       string                  `json:"email,omitempty" bson:"email,omitempty"`
	PasswordHash                string                  `json:"-" bson:"passwordHash"`
	Role                        string                  `json:"role" bson:"role"`
	AvatarURL                   string                  `json:"avatarUrl,omitempty" bson:"avatarUrl,omitempty"`
	AvatarPublicID              string                  `json:"-" bson:"avatarPublicId,omitempty"`
	Bio                         string                  `json:"bio,omitempty" bson:"bio,omitempty"`
	Location                    string                  `json:"location,omitempty" bson:"location,omitempty"`
	Verified                    bool                    `json:"verified" bson:"verified"`
	Language                    string                  `json:"language,omitempty" bson:"language,omitempty"`
	Currency                    string                  `json:"currency,omitempty" bson:"currency,omitempty"`
	NotificationPrefs           NotificationPreferences `json:"notificationPreferences" bson:"notificationPreferences"`
	NotificationPrefsConfigured bool                    `json:"-" bson:"notificationPrefsConfigured,omitempty"`
	ResetTokenHash              string                  `json:"-" bson:"resetTokenHash,omitempty"`
	ResetExpires                time.Time               `json:"-" bson:"resetExpires,omitempty"`
	CreatedAt                   time.Time               `json:"createdAt" bson:"createdAt"`
	UpdatedAt                   time.Time               `json:"updatedAt" bson:"updatedAt"`
}

type Vehicle struct {
	ID             primitive.ObjectID `json:"id" bson:"_id,omitempty"`
	SellerID       primitive.ObjectID `json:"sellerId" bson:"sellerId"`
	Make           string             `json:"make" bson:"make"`
	Model          string             `json:"model" bson:"model"`
	Year           int                `json:"year" bson:"year"`
	PriceRwf       int64              `json:"priceRwf" bson:"priceRwf"`
	Condition      string             `json:"condition" bson:"condition"`
	Fuel           string             `json:"fuel,omitempty" bson:"fuel,omitempty"`
	Transmission   string             `json:"transmission,omitempty" bson:"transmission,omitempty"`
	MileageKm      int                `json:"mileageKm" bson:"mileageKm"`
	Engine         string             `json:"engine,omitempty" bson:"engine,omitempty"`
	Color          string             `json:"color,omitempty" bson:"color,omitempty"`
	BodyType       string             `json:"bodyType,omitempty" bson:"bodyType,omitempty"`
	Description    string             `json:"description,omitempty" bson:"description,omitempty"`
	Location       string             `json:"location,omitempty" bson:"location,omitempty"`
	Images         []Image            `json:"images" bson:"images"`
	Status         string             `json:"status" bson:"status"`
	Featured       bool               `json:"featured" bson:"featured"`
	IsFavorite     bool               `json:"isFavorite,omitempty" bson:"-"`
	Views          int                `json:"views" bson:"views"`
	FavoritesCount int                `json:"favoritesCount" bson:"favoritesCount"`
	CommentsCount  int                `json:"commentsCount" bson:"commentsCount"`
	CreatedAt      time.Time          `json:"createdAt" bson:"createdAt"`
	UpdatedAt      time.Time          `json:"updatedAt" bson:"updatedAt"`
	SoldAt         *time.Time         `json:"soldAt,omitempty" bson:"soldAt,omitempty"`
	ExpiresAt      *time.Time         `json:"expiresAt,omitempty" bson:"expiresAt,omitempty"`
}

type Favorite struct {
	ID        primitive.ObjectID `json:"id" bson:"_id,omitempty"`
	UserID    primitive.ObjectID `json:"userId" bson:"userId"`
	VehicleID primitive.ObjectID `json:"vehicleId" bson:"vehicleId"`
	CreatedAt time.Time          `json:"createdAt" bson:"createdAt"`
}

// VehicleDislike hides a listing from the buyer's feed and keeps the reason
// they gave, so the "Not interested" list can show it back on demand.
type VehicleDislike struct {
	ID        primitive.ObjectID `json:"id" bson:"_id,omitempty"`
	UserID    primitive.ObjectID `json:"userId" bson:"userId"`
	VehicleID primitive.ObjectID `json:"vehicleId" bson:"vehicleId"`
	Reason    string             `json:"reason" bson:"reason"`
	CreatedAt time.Time          `json:"createdAt" bson:"createdAt"`
}

type Conversation struct {
	ID            primitive.ObjectID   `json:"id" bson:"_id,omitempty"`
	Participants  []primitive.ObjectID `json:"participants" bson:"participants"`
	VehicleID     primitive.ObjectID   `json:"vehicleId" bson:"vehicleId"`
	LastMessage   string               `json:"lastMessage" bson:"lastMessage"`
	LastMessageAt time.Time            `json:"lastMessageAt" bson:"lastMessageAt"`
	CreatedAt     time.Time            `json:"createdAt" bson:"createdAt"`
	UpdatedAt     time.Time            `json:"updatedAt" bson:"updatedAt"`
}

type Message struct {
	ID             primitive.ObjectID   `json:"id" bson:"_id,omitempty"`
	ConversationID primitive.ObjectID   `json:"conversationId" bson:"conversationId"`
	SenderID       primitive.ObjectID   `json:"senderId" bson:"senderId"`
	Body           string               `json:"body" bson:"body"`
	ReadBy         []primitive.ObjectID `json:"readBy" bson:"readBy"`
	CreatedAt      time.Time            `json:"createdAt" bson:"createdAt"`
}

// Notification is one persisted activity item for a single recipient. Related
// ids let the client open the exact car, comment or conversation.
type Notification struct {
	ID             primitive.ObjectID     `json:"id" bson:"_id,omitempty"`
	UserID         primitive.ObjectID     `json:"userId" bson:"userId"`
	ActorID        *primitive.ObjectID    `json:"actorId,omitempty" bson:"actorId,omitempty"`
	Type           string                 `json:"type" bson:"type"`
	Title          string                 `json:"title" bson:"title"`
	Body           string                 `json:"body,omitempty" bson:"body,omitempty"`
	VehicleID      *primitive.ObjectID    `json:"vehicleId,omitempty" bson:"vehicleId,omitempty"`
	CommentID      *primitive.ObjectID    `json:"commentId,omitempty" bson:"commentId,omitempty"`
	ConversationID *primitive.ObjectID    `json:"conversationId,omitempty" bson:"conversationId,omitempty"`
	Data           map[string]interface{} `json:"data,omitempty" bson:"data,omitempty"`
	Read           bool                   `json:"read" bson:"read"`
	CreatedAt      time.Time              `json:"createdAt" bson:"createdAt"`
	ReadAt         *time.Time             `json:"readAt,omitempty" bson:"readAt,omitempty"`
	// Vehicle is a denormalised snapshot attached by the API for the UI.
	Vehicle *NotificationVehicle `json:"vehicle,omitempty" bson:"-"`
}

// NotificationVehicle is the car preview shown inside a notification.
type NotificationVehicle struct {
	ID         string `json:"id"`
	Make       string `json:"make"`
	Model      string `json:"model"`
	Year       int    `json:"year"`
	PriceRwf   int64  `json:"priceRwf"`
	Image      string `json:"image,omitempty"`
	SellerName string `json:"sellerName,omitempty"`
}

// NotificationPreferences are the per-user delivery switches. In-app delivery
// is always stored; push and email are opt-in for when providers are wired.
type NotificationPreferences struct {
	NewListings     bool `json:"newListings" bson:"newListings"`
	Messages        bool `json:"messages" bson:"messages"`
	Comments        bool `json:"comments" bson:"comments"`
	Favorites       bool `json:"favorites" bson:"favorites"`
	SavedSearches   bool `json:"savedSearches" bson:"savedSearches"`
	PriceDrops      bool `json:"priceDrops" bson:"priceDrops"`
	AccountSecurity bool `json:"accountSecurity" bson:"accountSecurity"`
	Push            bool `json:"push" bson:"push"`
	Email           bool `json:"email" bson:"email"`
}

// DefaultNotificationPreferences keeps conversational alerts on and makes the
// high-volume new-listing feed opt-in.
func DefaultNotificationPreferences() NotificationPreferences {
	return NotificationPreferences{
		NewListings:     false,
		Messages:        true,
		Comments:        true,
		Favorites:       true,
		SavedSearches:   true,
		PriceDrops:      true,
		AccountSecurity: true,
		Push:            false,
		Email:           false,
	}
}

// BSON renders the switches as a document for updates and migrations.
func (p NotificationPreferences) BSON() map[string]interface{} {
	return map[string]interface{}{
		"newListings": p.NewListings, "messages": p.Messages, "comments": p.Comments,
		"favorites": p.Favorites, "savedSearches": p.SavedSearches, "priceDrops": p.PriceDrops,
		"accountSecurity": p.AccountSecurity, "push": p.Push, "email": p.Email,
	}
}

// SavedSearch stores the filters a user wants to be alerted about.
type SavedSearch struct {
	ID        primitive.ObjectID `json:"id" bson:"_id,omitempty"`
	UserID    primitive.ObjectID `json:"userId" bson:"userId"`
	Name      string             `json:"name" bson:"name"`
	Params    map[string]string  `json:"params" bson:"params"`
	CreatedAt time.Time          `json:"createdAt" bson:"createdAt"`
}

type Comment struct {
	ID        primitive.ObjectID  `json:"id" bson:"_id,omitempty"`
	VehicleID primitive.ObjectID  `json:"vehicleId" bson:"vehicleId"`
	UserID    primitive.ObjectID  `json:"userId" bson:"userId"`
	ParentID  *primitive.ObjectID `json:"parentId,omitempty" bson:"parentCommentId,omitempty"`
	Body      string              `json:"body" bson:"body"`
	IsDeleted bool                `json:"isDeleted" bson:"isDeleted"`
	CreatedAt time.Time           `json:"createdAt" bson:"createdAt"`
	UpdatedAt time.Time           `json:"updatedAt" bson:"updatedAt"`
}

type Review struct {
	ID         primitive.ObjectID `json:"id" bson:"_id,omitempty"`
	SellerID   primitive.ObjectID `json:"sellerId" bson:"sellerId"`
	ReviewerID primitive.ObjectID `json:"reviewerId" bson:"reviewerId"`
	VehicleID  primitive.ObjectID `json:"vehicleId,omitempty" bson:"vehicleId,omitempty"`
	Rating     int                `json:"rating" bson:"rating"`
	Body       string             `json:"body,omitempty" bson:"body,omitempty"`
	CreatedAt  time.Time          `json:"createdAt" bson:"createdAt"`
}

type VehicleView struct {
	ID        primitive.ObjectID  `json:"id" bson:"_id,omitempty"`
	VehicleID primitive.ObjectID  `json:"vehicleId" bson:"vehicleId"`
	UserID    *primitive.ObjectID `json:"userId,omitempty" bson:"userId,omitempty"`
	IP        string              `json:"-" bson:"ip,omitempty"`
	CreatedAt time.Time           `json:"createdAt" bson:"createdAt"`
}

type ContactEvent struct {
	ID        primitive.ObjectID  `json:"id" bson:"_id,omitempty"`
	VehicleID primitive.ObjectID  `json:"vehicleId" bson:"vehicleId"`
	UserID    *primitive.ObjectID `json:"userId,omitempty" bson:"userId,omitempty"`
	Channel   string              `json:"channel" bson:"channel"`
	CreatedAt time.Time           `json:"createdAt" bson:"createdAt"`
}

type Report struct {
	ID         primitive.ObjectID `json:"id" bson:"_id,omitempty"`
	ReporterID primitive.ObjectID `json:"reporterId" bson:"reporterId"`
	TargetType string             `json:"targetType" bson:"targetType"`
	TargetID   primitive.ObjectID `json:"targetId" bson:"targetId"`
	Reason     string             `json:"reason" bson:"reason"`
	Status     string             `json:"status" bson:"status"`
	CreatedAt  time.Time          `json:"createdAt" bson:"createdAt"`
}

type AdminAction struct {
	ID         primitive.ObjectID     `json:"id" bson:"_id,omitempty"`
	AdminID    primitive.ObjectID     `json:"adminId" bson:"adminId"`
	Action     string                 `json:"action" bson:"action"`
	TargetType string                 `json:"targetType" bson:"targetType"`
	TargetID   primitive.ObjectID     `json:"targetId,omitempty" bson:"targetId,omitempty"`
	Metadata   map[string]interface{} `json:"metadata,omitempty" bson:"metadata,omitempty"`
	CreatedAt  time.Time              `json:"createdAt" bson:"createdAt"`
}

// PublicUser is the safe projection returned by the API.
type PublicUser struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	Phone     string    `json:"phone,omitempty"`
	Email     string    `json:"email,omitempty"`
	Role      string    `json:"role"`
	AvatarURL string    `json:"avatarUrl,omitempty"`
	Bio       string    `json:"bio,omitempty"`
	Location  string    `json:"location,omitempty"`
	Verified  bool      `json:"verified"`
	Language  string    `json:"language,omitempty"`
	Currency  string    `json:"currency,omitempty"`
	JoinedAt  time.Time `json:"joinedAt"`
}

// ToPublicListing is the profile other users see. The phone number is the
// marketplace contact number shown on every listing, but the email address is
// private to the account owner and to administrators.
func (u *User) ToPublicListing() PublicUser {
	p := u.ToPublic(true)
	p.Email = ""
	return p
}

// ToPublic builds the API-safe user representation.
func (u *User) ToPublic(includePhone bool) PublicUser {
	p := PublicUser{
		ID:        u.ID.Hex(),
		Name:      u.Name,
		Email:     u.Email,
		Role:      u.Role,
		AvatarURL: u.AvatarURL,
		Bio:       u.Bio,
		Location:  u.Location,
		Verified:  u.Verified,
		Language:  u.Language,
		Currency:  u.Currency,
		JoinedAt:  u.CreatedAt,
	}
	if includePhone {
		p.Phone = u.Phone
	}
	return p
}
