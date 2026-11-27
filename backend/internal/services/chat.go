package services

import (
	"context"
	"strings"

	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"

	"github.com/kigalicarstrader/backend/internal/models"
	"github.com/kigalicarstrader/backend/internal/repositories"
)

// StartConversation opens (or reuses) the thread between a buyer and the seller
// of a vehicle.
func (s *Service) StartConversation(ctx context.Context, buyerID, vehicleID primitive.ObjectID) (*models.Conversation, error) {
	v, err := s.Store.VehicleByID(ctx, vehicleID)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return nil, ErrNotFound
		}
		return nil, err
	}
	if v.SellerID == buyerID {
		return nil, ErrInvalid
	}
	return s.Store.FindOrCreateConversation(ctx, buyerID, v.SellerID, vehicleID)
}

// StartDirectConversation opens (or reuses) a vehicle-free thread between two
// accounts so any registered member can be messaged directly.
func (s *Service) StartDirectConversation(ctx context.Context, senderID, recipientID primitive.ObjectID) (*models.Conversation, error) {
	if senderID.IsZero() || recipientID.IsZero() || senderID == recipientID {
		return nil, ErrInvalid
	}
	if _, err := s.Store.UserByID(ctx, recipientID); err != nil {
		if err == mongo.ErrNoDocuments {
			return nil, ErrNotFound
		}
		return nil, err
	}
	return s.Store.FindOrCreateDirectConversation(ctx, senderID, recipientID)
}

// ChatDirectory lists the registered accounts a user can start a chat with.
func (s *Service) ChatDirectory(ctx context.Context, viewerID primitive.ObjectID, q string, page, pageSize int) ([]repositories.ChatUser, int64, error) {
	return s.Store.ListChatUsers(ctx, viewerID, strings.TrimSpace(q), page, pageSize)
}

func (s *Service) Conversations(ctx context.Context, userID primitive.ObjectID, page, pageSize int) ([]repositories.ConversationView, int64, error) {
	return s.Store.ListConversations(ctx, userID, page, pageSize)
}

func (s *Service) Messages(ctx context.Context, conversationID, userID primitive.ObjectID, page, pageSize int) ([]models.Message, int64, error) {
	ok, err := s.Store.IsParticipant(ctx, conversationID, userID)
	if err != nil {
		return nil, 0, err
	}
	if !ok {
		return nil, 0, ErrForbidden
	}
	return s.Store.ListMessages(ctx, conversationID, page, pageSize)
}

// SendMessage persists a message and returns it with the participant ids so the
// caller can fan it out over WebSocket.
func (s *Service) SendMessage(ctx context.Context, conversationID, senderID primitive.ObjectID, body string) (*models.Message, []primitive.ObjectID, error) {
	body = strings.TrimSpace(body)
	if body == "" || len(body) > 4000 {
		return nil, nil, ErrInvalid
	}
	conv, err := s.Store.ConversationByID(ctx, conversationID)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return nil, nil, ErrNotFound
		}
		return nil, nil, err
	}
	member := false
	for _, p := range conv.Participants {
		if p == senderID {
			member = true
			break
		}
	}
	if !member {
		return nil, nil, ErrForbidden
	}

	msg := &models.Message{ConversationID: conversationID, SenderID: senderID, Body: body}
	if err := s.Store.CreateMessage(ctx, msg); err != nil {
		return nil, nil, err
	}
	if err := s.Store.TouchConversation(ctx, conversationID, truncate(body, 120)); err != nil {
		return nil, nil, err
	}

	for _, p := range conv.Participants {
		if p == senderID {
			continue
		}
		sender := senderID
		convID := conversationID
		s.notify(ctx, p, models.Notification{
			Type:           "message",
			Title:          "New message",
			Body:           truncate(body, 120),
			ActorID:        &sender,
			ConversationID: &convID,
			Data:           map[string]interface{}{"conversationId": conversationID.Hex(), "messageId": msg.ID.Hex()},
		})
	}
	return msg, conv.Participants, nil
}

func (s *Service) MarkConversationRead(ctx context.Context, conversationID, userID primitive.ObjectID) (int64, error) {
	ok, err := s.Store.IsParticipant(ctx, conversationID, userID)
	if err != nil {
		return 0, err
	}
	if !ok {
		return 0, ErrForbidden
	}
	return s.Store.MarkConversationRead(ctx, conversationID, userID)
}

// IsParticipant exposes the membership check to the WebSocket layer.
func (s *Service) IsParticipant(ctx context.Context, conversationID, userID primitive.ObjectID) (bool, error) {
	return s.Store.IsParticipant(ctx, conversationID, userID)
}

func (s *Service) UnreadCounts(ctx context.Context, userID primitive.ObjectID) (int64, int64, error) {
	messages, err := s.Store.UnreadMessageCount(ctx, userID)
	if err != nil {
		return 0, 0, err
	}
	notifications, err := s.Store.UnreadNotificationCount(ctx, userID)
	if err != nil {
		return 0, 0, err
	}
	return messages, notifications, nil
}

// CreateMessage is used by the seeder to preload a conversation.
func (s *Service) CreateMessage(ctx context.Context, conversationID, senderID primitive.ObjectID, body string) (*models.Message, error) {
	msg := &models.Message{ConversationID: conversationID, SenderID: senderID, Body: body}
	if err := s.Store.CreateMessage(ctx, msg); err != nil {
		return nil, err
	}
	if err := s.Store.TouchConversation(ctx, conversationID, truncate(body, 120)); err != nil {
		return nil, err
	}
	return msg, nil
}

// Participants returns the two account ids in a conversation after checking
// that the caller belongs to it.
func (s *Service) Participants(ctx context.Context, conversationID, userID primitive.ObjectID) ([]primitive.ObjectID, error) {
	conv, err := s.Store.ConversationByID(ctx, conversationID)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return nil, ErrNotFound
		}
		return nil, err
	}
	member := false
	for _, p := range conv.Participants {
		if p == userID {
			member = true
		}
	}
	if !member {
		return nil, ErrForbidden
	}
	return conv.Participants, nil
}

func (s *Service) MarkMessageRead(ctx context.Context, messageID, userID primitive.ObjectID) error {
	return s.Store.MarkMessageRead(ctx, messageID, userID)
}

// Peers lists accounts the user has conversations with (for presence fan-out).
func (s *Service) Peers(ctx context.Context, userID primitive.ObjectID) ([]primitive.ObjectID, error) {
	return s.Store.ConversationPeerIDs(ctx, userID)
}

func truncate(s string, n int) string {
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	return string(r[:n])
}
