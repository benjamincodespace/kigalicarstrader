package repositories

import (
	"context"

	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

// Store is the single gateway to MongoDB. Every query in the application goes
// through this package.
type Store struct {
	DB *mongo.Database
}

func New(db *mongo.Database) *Store { return &Store{DB: db} }

func (s *Store) users() *mongo.Collection         { return s.DB.Collection("users") }
func (s *Store) vehicles() *mongo.Collection      { return s.DB.Collection("vehicles") }
func (s *Store) favorites() *mongo.Collection     { return s.DB.Collection("favorites") }
func (s *Store) dislikes() *mongo.Collection      { return s.DB.Collection("dislikes") }
func (s *Store) conversations() *mongo.Collection { return s.DB.Collection("conversations") }
func (s *Store) messages() *mongo.Collection      { return s.DB.Collection("messages") }
func (s *Store) notifications() *mongo.Collection { return s.DB.Collection("notifications") }
func (s *Store) comments() *mongo.Collection      { return s.DB.Collection("comments") }
func (s *Store) reviews() *mongo.Collection       { return s.DB.Collection("reviews") }
func (s *Store) views() *mongo.Collection         { return s.DB.Collection("vehicle_views") }
func (s *Store) contacts() *mongo.Collection      { return s.DB.Collection("contact_events") }
func (s *Store) reports() *mongo.Collection       { return s.DB.Collection("reports") }
func (s *Store) savedSearches() *mongo.Collection { return s.DB.Collection("saved_searches") }
func (s *Store) adminActions() *mongo.Collection  { return s.DB.Collection("admin_actions") }

// Ping verifies the database is reachable.
func (s *Store) Ping(ctx context.Context) error {
	return s.DB.Client().Ping(ctx, nil)
}

func paginate(page, pageSize int) *options.FindOptions {
	return options.Find().SetSkip(int64((page - 1) * pageSize)).SetLimit(int64(pageSize))
}
