package services

import (
	"context"
	"strings"

	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"

	"github.com/kigalicarstrader/backend/internal/models"
	"github.com/kigalicarstrader/backend/internal/repositories"
)

func (s *Service) ListFavorites(ctx context.Context, userID primitive.ObjectID, page, pageSize int) ([]models.Vehicle, int64, error) {
	return s.Store.FavoriteVehicles(ctx, userID, page, pageSize)
}

func (s *Service) AddFavorite(ctx context.Context, userID, vehicleID primitive.ObjectID) error {
	v, err := s.Store.VehicleByID(ctx, vehicleID)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return ErrNotFound
		}
		return err
	}
	if v.SellerID == userID {
		return ErrInvalid
	}
	added, err := s.Store.AddFavorite(ctx, userID, vehicleID)
	if err != nil {
		return err
	}
	if added {
		_ = s.Store.IncrementVehicleFavorite(ctx, vehicleID, 1)
		actor := userID
		vehicleIDCopy := v.ID
		s.notify(ctx, v.SellerID, models.Notification{
			Type:      "favorite",
			Title:     "Someone saved your car",
			Body:      v.Make + " " + v.Model,
			ActorID:   &actor,
			VehicleID: &vehicleIDCopy,
			Data:      map[string]interface{}{"vehicleId": v.ID.Hex()},
		})
	}
	return nil
}

func (s *Service) RemoveFavorite(ctx context.Context, userID, vehicleID primitive.ObjectID) error {
	removed, err := s.Store.RemoveFavorite(ctx, userID, vehicleID)
	if err != nil {
		return err
	}
	if removed {
		_ = s.Store.IncrementVehicleFavorite(ctx, vehicleID, -1)
	}
	return nil
}

// ---- Not interested ----

func (s *Service) ListDislikes(ctx context.Context, userID primitive.ObjectID, page, pageSize int) ([]repositories.DislikedVehicle, int64, error) {
	return s.Store.DislikedVehicles(ctx, userID, page, pageSize)
}

func (s *Service) AddDislike(ctx context.Context, userID, vehicleID primitive.ObjectID, reason string) error {
	if _, err := s.Store.VehicleByID(ctx, vehicleID); err != nil {
		if err == mongo.ErrNoDocuments {
			return ErrNotFound
		}
		return err
	}
	reason = strings.TrimSpace(reason)
	if runes := []rune(reason); len(runes) > 300 {
		reason = string(runes[:300])
	}
	_, err := s.Store.AddDislike(ctx, userID, vehicleID, reason)
	return err
}

func (s *Service) RemoveDislike(ctx context.Context, userID, vehicleID primitive.ObjectID) error {
	_, err := s.Store.RemoveDislike(ctx, userID, vehicleID)
	return err
}

func (s *Service) AddComment(ctx context.Context, vehicleID, userID primitive.ObjectID, body string, parentID *primitive.ObjectID) (*repositories.CommentView, error) {
	body, err := cleanComment(body)
	if err != nil {
		return nil, err
	}
	v, err := s.Store.VehicleByID(ctx, vehicleID)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return nil, ErrNotFound
		}
		return nil, err
	}

	notifyUser := v.SellerID
	effectiveParent := parentID
	if parentID != nil {
		parent, err := s.Store.CommentByID(ctx, *parentID)
		if err == mongo.ErrNoDocuments {
			return nil, ErrNotFound
		}
		if err != nil {
			return nil, err
		}
		if parent.IsDeleted {
			return nil, ErrInvalid
		}
		if parent.VehicleID != vehicleID {
			return nil, ErrInvalid
		}
		// Replies are one level deep: a reply to a reply joins the same thread.
		if parent.ParentID != nil {
			effectiveParent = parent.ParentID
		}
		notifyUser = parent.UserID
	}

	c := &models.Comment{VehicleID: vehicleID, UserID: userID, Body: body, ParentID: effectiveParent}
	if err := s.Store.AddComment(ctx, c); err != nil {
		return nil, err
	}

	if notifyUser != userID {
		actor := userID
		vehicleIDCopy, commentID := v.ID, c.ID
		eventType := "comment"
		title := "New comment on your car"
		if effectiveParent != nil {
			eventType = "reply"
			title = "New reply to your comment"
		}
		s.notify(ctx, notifyUser, models.Notification{
			Type:      eventType,
			Title:     title,
			Body:      body,
			ActorID:   &actor,
			VehicleID: &vehicleIDCopy,
			CommentID: &commentID,
			Data:      map[string]interface{}{"vehicleId": v.ID.Hex(), "commentId": c.ID.Hex()},
		})
	}
	return s.Store.CommentViewByID(ctx, c.ID)
}

func (s *Service) ListComments(ctx context.Context, vehicleID primitive.ObjectID, page, pageSize int) ([]repositories.CommentView, int64, int64, error) {
	if _, err := s.Store.VehicleByID(ctx, vehicleID); err != nil {
		if err == mongo.ErrNoDocuments {
			return nil, 0, 0, ErrNotFound
		}
		return nil, 0, 0, err
	}
	return s.Store.ListComments(ctx, vehicleID, page, pageSize)
}

// CommentVehicle resolves the listing a comment belongs to (used when replying).
func (s *Service) CommentVehicle(ctx context.Context, commentID primitive.ObjectID) (primitive.ObjectID, error) {
	c, err := s.Store.CommentByID(ctx, commentID)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return primitive.NilObjectID, ErrNotFound
		}
		return primitive.NilObjectID, err
	}
	if c.IsDeleted {
		return primitive.NilObjectID, ErrNotFound
	}
	return c.VehicleID, nil
}

func (s *Service) UpdateComment(ctx context.Context, commentID, userID primitive.ObjectID, body string) (*repositories.CommentView, error) {
	body, err := cleanComment(body)
	if err != nil {
		return nil, err
	}
	c, err := s.Store.CommentByID(ctx, commentID)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return nil, ErrNotFound
		}
		return nil, err
	}
	if c.IsDeleted {
		return nil, ErrNotFound
	}
	if c.UserID != userID {
		return nil, ErrForbidden
	}
	return s.Store.UpdateCommentBody(ctx, commentID, body)
}

// DeleteComment removes the caller's own comment. Administrators may remove any
// comment as a moderation action; the stored row is hidden, not destroyed.
func (s *Service) DeleteComment(ctx context.Context, commentID, userID primitive.ObjectID, isAdmin bool) (int64, error) {
	c, err := s.Store.CommentByID(ctx, commentID)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return 0, ErrNotFound
		}
		return 0, err
	}
	if c.IsDeleted {
		return 0, ErrNotFound
	}
	if c.UserID != userID && !isAdmin {
		return 0, ErrForbidden
	}
	if isAdmin && c.UserID != userID {
		seller := c.UserID
		s.notify(ctx, seller, models.Notification{
			Type:  "comment_removed",
			Title: "Your comment was removed by a moderator",
			Body:  "A comment on a listing was removed for breaking the marketplace rules.",
		})
	}
	removed, err := s.Store.SoftDeleteComment(ctx, c)
	if err != nil {
		return 0, err
	}
	if isAdmin && c.UserID != userID {
		_ = s.Store.LogAdminAction(ctx, &models.AdminAction{
			AdminID: userID, Action: "comment.deleted", TargetType: "comment",
			TargetID: c.ID, Metadata: map[string]interface{}{"vehicleId": c.VehicleID.Hex()},
		})
	}
	return removed, nil
}

func (s *Service) ReportComment(ctx context.Context, commentID, reporterID primitive.ObjectID, reason string) (bool, error) {
	c, err := s.Store.CommentByID(ctx, commentID)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return false, ErrNotFound
		}
		return false, err
	}
	if c.UserID == reporterID {
		return false, ErrInvalid
	}
	reason = strings.TrimSpace(reason)
	if reason == "" {
		reason = "Inappropriate comment"
	}
	if len([]rune(reason)) > 500 {
		return false, ErrInvalid
	}
	vid := c.VehicleID
	reporter := reporterID
	cid := c.ID
	s.notify(ctx, c.UserID, models.Notification{
		Type:      "report",
		Title:     "Someone reported your comment",
		Body:      "A moderator will review it.",
		ActorID:   &reporter,
		VehicleID: &vid,
		CommentID: &cid,
	})
	return s.Store.UpsertReport(ctx, &models.Report{
		ReporterID: reporterID, TargetType: "comment", TargetID: c.ID, Reason: reason,
	})
}

func (s *Service) ReportVehicle(ctx context.Context, vehicleID, reporterID primitive.ObjectID, reason string) (bool, error) {
	v, err := s.Store.VehicleByID(ctx, vehicleID)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return false, ErrNotFound
		}
		return false, err
	}
	if v.SellerID == reporterID {
		return false, ErrInvalid
	}
	reason = strings.TrimSpace(reason)
	if reason == "" {
		return false, ErrInvalid
	}
	if len([]rune(reason)) > 500 {
		return false, ErrInvalid
	}
	reporter := reporterID
	vid := v.ID
	s.notify(ctx, v.SellerID, models.Notification{
		Type:      "report",
		Title:     "Someone reported your listing",
		Body:      v.Make + " " + v.Model + ": a moderator will review it.",
		ActorID:   &reporter,
		VehicleID: &vid,
	})
	return s.Store.UpsertReport(ctx, &models.Report{
		ReporterID: reporterID, TargetType: "vehicle", TargetID: v.ID, Reason: reason,
	})
}

func (s *Service) ListingReports(ctx context.Context, status string, page, pageSize int) ([]repositories.ReportView, int64, error) {
	return s.Store.ListReports(ctx, status, page, pageSize)
}

func (s *Service) ResolveReport(ctx context.Context, adminID, reportID primitive.ObjectID, status string) error {
	if status != "dismissed" && status != "resolved" {
		return ErrInvalid
	}
	if err := s.Store.SetReportStatus(ctx, reportID, status); err != nil {
		return ErrNotFound
	}
	_ = s.Store.LogAdminAction(ctx, &models.AdminAction{
		AdminID: adminID, Action: "report." + status, TargetType: "report", TargetID: reportID,
	})
	return nil
}

func cleanComment(body string) (string, error) {
	body = strings.TrimSpace(body)
	if len([]rune(body)) < 1 || len([]rune(body)) > 1000 {
		return "", ErrInvalid
	}
	return body, nil
}

func (s *Service) AddReview(ctx context.Context, sellerID, reviewerID primitive.ObjectID, rating int, body string) error {
	if rating < 1 || rating > 5 {
		return ErrInvalid
	}
	if sellerID == reviewerID {
		return ErrInvalid
	}
	if _, err := s.Store.UserByID(ctx, sellerID); err != nil {
		return ErrNotFound
	}
	r := &models.Review{SellerID: sellerID, ReviewerID: reviewerID, Rating: rating, Body: strings.TrimSpace(body)}
	if err := s.Store.AddReview(ctx, r); err != nil {
		if repositories.IsDuplicateKey(err) {
			return ErrConflict
		}
		return err
	}
	actor := reviewerID
	s.notify(ctx, sellerID, models.Notification{
		Type:    "review",
		Title:   "New review",
		Body:    body,
		ActorID: &actor,
	})
	return nil
}

func (s *Service) ListReviews(ctx context.Context, sellerID primitive.ObjectID, page, pageSize int) ([]repositories.ReviewView, int64, repositories.RatingSummary, error) {
	items, total, err := s.Store.ListReviews(ctx, sellerID, page, pageSize)
	if err != nil {
		return nil, 0, repositories.RatingSummary{}, err
	}
	summary, err := s.Store.RatingFor(ctx, sellerID)
	if err != nil {
		return nil, 0, repositories.RatingSummary{}, err
	}
	return items, total, summary, nil
}

func (s *Service) SellerProfile(ctx context.Context, sellerID primitive.ObjectID, viewer primitive.ObjectID, page, pageSize int) (models.PublicUser, repositories.RatingSummary, []models.Vehicle, int64, error) {
	u, err := s.Store.UserByID(ctx, sellerID)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return models.PublicUser{}, repositories.RatingSummary{}, nil, 0, ErrNotFound
		}
		return models.PublicUser{}, repositories.RatingSummary{}, nil, 0, err
	}
	rating, err := s.Store.RatingFor(ctx, sellerID)
	if err != nil {
		return models.PublicUser{}, repositories.RatingSummary{}, nil, 0, err
	}
	cars, total, err := s.Store.ListVehicles(ctx, repositories.VehicleFilter{
		SellerID: sellerID, Status: models.StatusActive, Page: page, PageSize: pageSize, Sort: repositories.SortNewest,
	})
	if err != nil {
		return models.PublicUser{}, repositories.RatingSummary{}, nil, 0, err
	}
	return u.ToPublic(false), rating, cars, total, nil
}
