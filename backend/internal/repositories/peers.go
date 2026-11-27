package repositories

import (
	"context"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
)

// ConversationPeerIDs returns every other participant in the user's threads,
// used to broadcast presence updates.
func (s *Store) ConversationPeerIDs(ctx context.Context, userID primitive.ObjectID) ([]primitive.ObjectID, error) {
	pipeline := bson.A{
		bson.M{"$match": bson.M{"participants": userID}},
		bson.M{"$unwind": "$participants"},
		bson.M{"$match": bson.M{"participants": bson.M{"$ne": userID}}},
		bson.M{"$group": bson.M{"_id": "$participants"}},
	}
	cur, err := s.conversations().Aggregate(ctx, pipeline)
	if err != nil {
		return nil, err
	}
	defer cur.Close(ctx)
	var rows []struct {
		ID primitive.ObjectID `bson:"_id"`
	}
	if err := cur.All(ctx, &rows); err != nil {
		return nil, err
	}
	ids := make([]primitive.ObjectID, 0, len(rows))
	for _, r := range rows {
		ids = append(ids, r.ID)
	}
	return ids, nil
}
