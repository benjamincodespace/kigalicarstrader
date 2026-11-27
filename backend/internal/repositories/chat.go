package repositories

import (
	"context"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"

	"github.com/kigalicarstrader/backend/internal/models"
)

type ChatUser struct {
	ID        primitive.ObjectID `bson:"_id" json:"id"`
	Name      string             `bson:"name" json:"name"`
	AvatarURL string             `bson:"avatarUrl" json:"avatarUrl,omitempty"`
	Verified  bool               `bson:"verified" json:"verified"`
}

type ChatVehicle struct {
	ID     primitive.ObjectID `bson:"_id" json:"id"`
	Make   string             `bson:"make" json:"make"`
	Model  string             `bson:"model" json:"model"`
	Year   int                `bson:"year" json:"year"`
	Price  int64              `bson:"priceRwf" json:"priceRwf"`
	Status string             `bson:"status" json:"status"`
	Image  string             `bson:"image" json:"image"`
}

type ConversationView struct {
	ID            primitive.ObjectID `bson:"_id" json:"id"`
	OtherUser     ChatUser           `bson:"otherUser" json:"otherUser"`
	Vehicle       ChatVehicle        `bson:"vehicle" json:"vehicle"`
	LastMessage   string             `bson:"lastMessage" json:"lastMessage"`
	LastMessageAt time.Time          `bson:"lastMessageAt" json:"lastMessageAt"`
	Unread        int                `bson:"unread" json:"unread"`
}

// FindOrCreateConversation returns the existing thread for a buyer/seller/vehicle
// trio, creating it when it does not exist yet.
func (s *Store) FindOrCreateConversation(ctx context.Context, a, b, vehicleID primitive.ObjectID) (*models.Conversation, error) {
	filter := bson.M{
		"participants": bson.M{"$all": []primitive.ObjectID{a, b}},
		"$expr":        bson.M{"$eq": bson.A{"$vehicleId", vehicleID}},
	}
	var existing models.Conversation
	err := s.conversations().FindOne(ctx, bson.M{
		"participants": bson.M{"$all": []primitive.ObjectID{a, b}},
		"vehicleId":    vehicleID,
	}).Decode(&existing)
	if err == nil {
		return &existing, nil
	}
	if err != mongo.ErrNoDocuments {
		_ = filter
		return nil, err
	}

	now := time.Now().UTC()
	conv := models.Conversation{
		Participants:  []primitive.ObjectID{a, b},
		VehicleID:     vehicleID,
		LastMessageAt: now,
		CreatedAt:     now,
		UpdatedAt:     now,
	}
	res, err := s.conversations().InsertOne(ctx, conv)
	if err != nil {
		return nil, err
	}
	conv.ID = res.InsertedID.(primitive.ObjectID)
	return &conv, nil
}

// FindOrCreateDirectConversation returns the thread between two people that is
// not tied to a vehicle, creating it on first contact.
func (s *Store) FindOrCreateDirectConversation(ctx context.Context, a, b primitive.ObjectID) (*models.Conversation, error) {
	filter := bson.M{
		"participants": bson.M{"$all": []primitive.ObjectID{a, b}, "$size": 2},
		"vehicleId":    primitive.NilObjectID,
	}
	var existing models.Conversation
	err := s.conversations().FindOne(ctx, filter).Decode(&existing)
	if err == nil {
		return &existing, nil
	}
	if err != mongo.ErrNoDocuments {
		return nil, err
	}

	now := time.Now().UTC()
	conv := models.Conversation{
		Participants:  []primitive.ObjectID{a, b},
		VehicleID:     primitive.NilObjectID,
		LastMessageAt: now,
		CreatedAt:     now,
		UpdatedAt:     now,
	}
	res, err := s.conversations().InsertOne(ctx, conv)
	if err != nil {
		return nil, err
	}
	conv.ID = res.InsertedID.(primitive.ObjectID)
	return &conv, nil
}

func (s *Store) ConversationByID(ctx context.Context, id primitive.ObjectID) (*models.Conversation, error) {
	var c models.Conversation
	if err := s.conversations().FindOne(ctx, bson.M{"_id": id}).Decode(&c); err != nil {
		return nil, err
	}
	return &c, nil
}

func (s *Store) ListConversations(ctx context.Context, userID primitive.ObjectID, page, pageSize int) ([]ConversationView, int64, error) {
	total, err := s.conversations().CountDocuments(ctx, bson.M{"participants": userID})
	if err != nil {
		return nil, 0, err
	}

	pipeline := bson.A{
		bson.M{"$match": bson.M{"participants": userID}},
		bson.M{"$sort": bson.M{"lastMessageAt": -1}},
		bson.M{"$skip": int64((page - 1) * pageSize)},
		bson.M{"$limit": int64(pageSize)},
		bson.M{"$lookup": bson.M{"from": "users", "localField": "participants", "foreignField": "_id", "as": "users"}},
		bson.M{"$lookup": bson.M{"from": "vehicles", "localField": "vehicleId", "foreignField": "_id", "as": "vehicleDoc"}},
		bson.M{"$lookup": bson.M{
			"from": "messages",
			"let":  bson.M{"cid": "$_id"},
			"pipeline": bson.A{
				bson.M{"$match": bson.M{"$expr": bson.M{"$and": bson.A{
					bson.M{"$eq": bson.A{"$conversationId", "$$cid"}},
					bson.M{"$ne": bson.A{"$senderId", userID}},
					bson.M{"$not": bson.A{bson.M{"$in": bson.A{userID, "$readBy"}}}},
				}}}},
				bson.M{"$count": "n"},
			},
			"as": "unreadAgg",
		}},
		bson.M{"$project": bson.M{
			"lastMessage":   1,
			"lastMessageAt": 1,
			"otherUser": bson.M{"$first": bson.M{"$filter": bson.M{
				"input": "$users",
				"as":    "u",
				"cond":  bson.M{"$ne": bson.A{"$$u._id", userID}},
			}}},
			"vehicleDoc": bson.M{"$first": "$vehicleDoc"},
			"unread":     bson.M{"$ifNull": bson.A{bson.M{"$first": "$unreadAgg.n"}, 0}},
		}},
		bson.M{"$project": bson.M{
			"lastMessage": 1, "lastMessageAt": 1, "unread": 1,
			"otherUser._id": 1, "otherUser.name": 1, "otherUser.avatarUrl": 1, "otherUser.verified": 1,
			"vehicle._id": "$vehicleDoc._id", "vehicle.make": "$vehicleDoc.make", "vehicle.model": "$vehicleDoc.model",
			"vehicle.year": "$vehicleDoc.year", "vehicle.priceRwf": "$vehicleDoc.priceRwf",
			"vehicle.status": "$vehicleDoc.status",
			"vehicle.image":  bson.M{"$ifNull": bson.A{bson.M{"$first": "$vehicleDoc.images.url"}, ""}},
		}},
	}

	cur, err := s.conversations().Aggregate(ctx, pipeline)
	if err != nil {
		return nil, 0, err
	}
	defer cur.Close(ctx)

	// Always an allocated slice: an empty list must serialise as [] and never as
	// null, because the client renders conversation lists with .map().
	out := make([]ConversationView, 0, pageSize)
	if err := cur.All(ctx, &out); err != nil {
		return nil, 0, err
	}
	return out, total, nil
}

func (s *Store) TouchConversation(ctx context.Context, id primitive.ObjectID, lastMessage string) error {
	now := time.Now().UTC()
	_, err := s.conversations().UpdateOne(ctx, bson.M{"_id": id}, bson.M{"$set": bson.M{
		"lastMessage":   lastMessage,
		"lastMessageAt": now,
		"updatedAt":     now,
	}})
	return err
}

func (s *Store) IsParticipant(ctx context.Context, conversationID, userID primitive.ObjectID) (bool, error) {
	n, err := s.conversations().CountDocuments(ctx, bson.M{
		"_id":          conversationID,
		"participants": userID,
	})
	return n > 0, err
}

func (s *Store) CreateMessage(ctx context.Context, m *models.Message) error {
	m.CreatedAt = time.Now().UTC()
	if m.ReadBy == nil {
		m.ReadBy = []primitive.ObjectID{m.SenderID}
	}
	res, err := s.messages().InsertOne(ctx, m)
	if err != nil {
		return err
	}
	m.ID = res.InsertedID.(primitive.ObjectID)
	return nil
}

func (s *Store) ListMessages(ctx context.Context, conversationID primitive.ObjectID, page, pageSize int) ([]models.Message, int64, error) {
	filter := bson.M{"conversationId": conversationID}
	total, err := s.messages().CountDocuments(ctx, filter)
	if err != nil {
		return nil, 0, err
	}
	opts := options.Find().SetSort(bson.M{"createdAt": -1}).SetSkip(int64((page - 1) * pageSize)).SetLimit(int64(pageSize))
	cur, err := s.messages().Find(ctx, filter, opts)
	if err != nil {
		return nil, 0, err
	}
	defer cur.Close(ctx)
	// A thread with no messages must answer with [] rather than null: the client
	// renders the list with .map() and rejects a null payload.
	out := make([]models.Message, 0, pageSize)
	if err := cur.All(ctx, &out); err != nil {
		return nil, 0, err
	}
	// Return oldest-first for chat rendering.
	for i, j := 0, len(out)-1; i < j; i, j = i+1, j-1 {
		out[i], out[j] = out[j], out[i]
	}
	// Messages written before read receipts existed can hold a null readBy; hand
	// the client an empty array so read-state checks never run on null.
	for i := range out {
		if out[i].ReadBy == nil {
			out[i].ReadBy = make([]primitive.ObjectID, 0)
		}
	}
	return out, total, nil
}

// MarkConversationRead flags every message from the other participant as read.
func (s *Store) MarkConversationRead(ctx context.Context, conversationID, userID primitive.ObjectID) (int64, error) {
	res, err := s.messages().UpdateMany(ctx,
		bson.M{"conversationId": conversationID, "senderId": bson.M{"$ne": userID}, "readBy": bson.M{"$ne": userID}},
		bson.M{"$addToSet": bson.M{"readBy": userID}},
	)
	if err != nil {
		return 0, err
	}
	return res.ModifiedCount, nil
}

// MarkMessageRead flags one message as read.
func (s *Store) MarkMessageRead(ctx context.Context, messageID, userID primitive.ObjectID) error {
	_, err := s.messages().UpdateOne(ctx, bson.M{"_id": messageID}, bson.M{"$addToSet": bson.M{"readBy": userID}})
	return err
}

// UnreadMessageCount counts unread messages across all threads for a user.
func (s *Store) UnreadMessageCount(ctx context.Context, userID primitive.ObjectID) (int64, error) {
	convs, err := s.conversations().Find(ctx, bson.M{"participants": userID})
	if err != nil {
		return 0, err
	}
	defer convs.Close(ctx)
	var ids []primitive.ObjectID
	for convs.Next(ctx) {
		var c struct {
			ID primitive.ObjectID `bson:"_id"`
		}
		if err := convs.Decode(&c); err != nil {
			return 0, err
		}
		ids = append(ids, c.ID)
	}
	if err := convs.Err(); err != nil {
		return 0, err
	}
	if len(ids) == 0 {
		return 0, nil
	}
	return s.messages().CountDocuments(ctx, bson.M{
		"conversationId": bson.M{"$in": ids},
		"senderId":       bson.M{"$ne": userID},
		"readBy":         bson.M{"$ne": userID},
	})
}

func (s *Store) CountMessages(ctx context.Context) (int64, error) {
	return s.messages().CountDocuments(ctx, bson.M{})
}
