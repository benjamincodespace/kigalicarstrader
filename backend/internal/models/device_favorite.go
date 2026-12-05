package models

import (
	"time"

	"go.mongodb.org/mongo-driver/bson/primitive"
)

// DeviceFavorite is a car a guest saved in this browser before signing in.
//
// Visitors stay anonymous: the kct_device cookie groups one browser's hearts
// together, and the listing card is stored as it looked when it was saved, so
// /favorites can still draw it if the listing changes or disappears.
type DeviceFavorite struct {
	ID       primitive.ObjectID `bson:"_id,omitempty"`
	DeviceID string             `bson:"deviceId"`
	// VehicleID is repeated outside the snapshot so it can be indexed.
	VehicleID string `bson:"vehicleId"`
	// VehicleJSON is the card exactly as the browser sent it. JSON text keeps
	// numbers and nesting byte-for-byte instead of drifting through floats.
	VehicleJSON string    `bson:"vehicleJson"`
	CreatedAt   time.Time `bson:"createdAt"`
}
