package main

import (
	"context"
	"log"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"

	"github.com/kigalicarstrader/backend/internal/config"
	"github.com/kigalicarstrader/backend/internal/database"
	"github.com/kigalicarstrader/backend/internal/models"
	"github.com/kigalicarstrader/backend/internal/repositories"
	"github.com/kigalicarstrader/backend/internal/utils"
)

// Seed inserts two demo accounts and the showroom listings. Safe to re-run:
// it clears only the vehicles it owns and upserts the users by phone.
func main() {
	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("configuration: %v", err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()

	db, disconnect, err := database.Connect(ctx, cfg.MongoURI, cfg.MongoDatabase, cfg.MongoMaxPool)
	if err != nil {
		log.Fatalf("mongodb: %v", err)
	}
	defer disconnect(context.Background())

	if err := database.EnsureIndexes(ctx, db); err != nil {
		log.Fatalf("indexes: %v", err)
	}

	store := repositories.New(db)
	password := "Password123!"
	hash, err := utils.HashPassword(password)
	if err != nil {
		log.Fatalf("hash: %v", err)
	}

	seller, err := ensureUser(ctx, store, &models.User{
		Name: "Jean Claude", Phone: "+250788123456", PasswordHash: hash,
		Role: models.RoleUser, Verified: true, Location: "Kigali",
		Bio: "Passionate car seller in Kigali. Always providing quality and trusted services.",
	})
	if err != nil {
		log.Fatalf("seller: %v", err)
	}

	buyer, err := ensureUser(ctx, store, &models.User{
		Name: "Aline Mukamana", Phone: "+250788223344", PasswordHash: hash,
		Role: models.RoleUser, Location: "Kigali",
	})
	if err != nil {
		log.Fatalf("buyer: %v", err)
	}

	if _, err := ensureUser(ctx, store, &models.User{
		Name: "Admin", Phone: "+250788000000", PasswordHash: hash,
		Role: models.RoleAdmin, Verified: true,
	}); err != nil {
		log.Fatalf("admin: %v", err)
	}

	// Remove previous seeded listings for the seller.
	if _, err := db.Collection("vehicles").DeleteMany(ctx, bson.M{"sellerId": seller.ID, "seeded": true}); err != nil {
		log.Fatalf("cleanup: %v", err)
	}

	var vehicleIDs []primitive.ObjectID
	for _, v := range seedVehicles(seller.ID) {
		res, err := db.Collection("vehicles").InsertOne(ctx, v)
		if err != nil {
			log.Fatalf("insert vehicle: %v", err)
		}
		vehicleIDs = append(vehicleIDs, res.InsertedID.(primitive.ObjectID))
	}

	// A conversation with messages so the Messages screen is populated.
	if len(vehicleIDs) > 0 {
		conv, err := store.FindOrCreateConversation(ctx, buyer.ID, seller.ID, vehicleIDs[0])
		if err != nil {
			log.Fatalf("conversation: %v", err)
		}
		msg := &models.Message{ConversationID: conv.ID, SenderID: buyer.ID, Body: "Is this car still available?"}
		if err := store.CreateMessage(ctx, msg); err != nil {
			log.Fatalf("seed message: %v", err)
		}
		if err := store.TouchConversation(ctx, conv.ID, msg.Body); err != nil {
			log.Fatalf("seed conversation: %v", err)
		}
	}

	log.Printf("seeded: seller=%s buyer=%s password=%s", seller.Phone, buyer.Phone, password)
}

func ensureUser(ctx context.Context, store *repositories.Store, u *models.User) (*models.User, error) {
	existing, err := store.UserByPhone(ctx, u.Phone)
	if err == nil {
		return existing, nil
	}
	if err != mongo.ErrNoDocuments {
		return nil, err
	}
	if err := store.CreateUser(ctx, u); err != nil {
		return nil, err
	}
	return u, nil
}

func seedVehicles(sellerID primitive.ObjectID) []bson.M {
	now := time.Now().UTC()
	img := func(name string) []models.Image {
		return []models.Image{{URL: "/images/" + name}}
	}
	base := func(make, model string, year int, price int64, condition, fuel, transmission, body, color, engine, desc, main string, extra ...string) bson.M {
		images := img(main)
		for _, e := range extra {
			images = append(images, models.Image{URL: "/images/" + e})
		}
		return bson.M{
			"sellerId": sellerID, "make": make, "model": model, "year": year, "priceRwf": price,
			"condition": condition, "fuel": fuel, "transmission": transmission, "bodyType": body,
			"color": color, "engine": engine, "mileageKm": 30000, "description": desc,
			"location": "Kigali", "images": images, "status": models.StatusActive,
			"featured": false, "views": 0, "favoritesCount": 0, "commentsCount": 0,
			"seeded": true, "createdAt": now, "updatedAt": now, "expiresAt": now.AddDate(0, 0, 60),
		}
	}

	return []bson.M{
		base("Toyota", "RAV4", 2024, 40_000_000, "new", "Petrol", "Automatic", "SUV", "White", "2.5L",
			"The Toyota RAV4 is a reliable, stylish and fuel-efficient SUV, perfect for both city and long-distance travel.",
			"rav4-white.jpg", "rav4-rear.jpg", "rav4-interior.jpg"),
		base("Mercedes-Benz", "C-Class", 2019, 32_000_000, "used", "Diesel", "Automatic", "Sedan", "Black", "2.0L",
			"A refined executive sedan with a full service history and low running costs.", "cclass-black.jpg"),
		base("BMW", "X5", 2024, 85_000_000, "new", "Petrol", "Automatic", "SUV", "White", "3.0L",
			"Seven-seat luxury SUV with panoramic roof, adaptive suspension and driver assistance.", "x5-white.jpg"),
		base("Honda", "CR-V", 2020, 28_000_000, "used", "Petrol", "Automatic", "SUV", "Black", "1.5L",
			"Spacious family SUV with a smooth automatic gearbox and excellent fuel economy.", "crv-black.jpg"),
		base("Nissan", "X-Trail", 2019, 25_000_000, "used", "Petrol", "Automatic", "SUV", "Silver", "2.0L",
			"Well-kept X-Trail with room for seven and a comfortable ride on Rwandan roads.", "xtrail-silver.jpg"),
		base("Land Rover", "Range Rover Evoque", 2024, 90_000_000, "new", "Petrol", "Automatic", "SUV", "Black", "2.0L",
			"Compact luxury SUV with a premium cabin, all-wheel drive and a bold stance.", "evoque-black.jpg"),
		base("Toyota", "RAV4", 2022, 32_000_000, "used", "Petrol", "Automatic", "SUV", "Black", "2.5L",
			"The Toyota RAV4 is a reliable, stylish and fuel-efficient SUV, perfect for both city and long-distance travel.",
			"rav4-black.jpg"),
	}
}
