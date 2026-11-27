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

// ---- Favorites ----

func (s *Store) AddFavorite(ctx context.Context, userID, vehicleID primitive.ObjectID) (bool, error) {
	_, err := s.favorites().InsertOne(ctx, models.Favorite{
		UserID:    userID,
		VehicleID: vehicleID,
		CreatedAt: time.Now().UTC(),
	})
	if err != nil {
		if mongo.IsDuplicateKeyError(err) {
			return false, nil
		}
		return false, err
	}
	return true, nil
}

func (s *Store) RemoveFavorite(ctx context.Context, userID, vehicleID primitive.ObjectID) (bool, error) {
	res, err := s.favorites().DeleteOne(ctx, bson.M{"userId": userID, "vehicleId": vehicleID})
	if err != nil {
		return false, err
	}
	return res.DeletedCount > 0, nil
}

func (s *Store) IsFavorite(ctx context.Context, userID, vehicleID primitive.ObjectID) (bool, error) {
	n, err := s.favorites().CountDocuments(ctx, bson.M{"userId": userID, "vehicleId": vehicleID})
	return n > 0, err
}

func (s *Store) FavoriteVehicles(ctx context.Context, userID primitive.ObjectID, page, pageSize int) ([]models.Vehicle, int64, error) {
	total, err := s.favorites().CountDocuments(ctx, bson.M{"userId": userID})
	if err != nil {
		return nil, 0, err
	}
	pipeline := bson.A{
		bson.M{"$match": bson.M{"userId": userID}},
		bson.M{"$sort": bson.M{"createdAt": -1}},
		bson.M{"$skip": int64((page - 1) * pageSize)},
		bson.M{"$limit": int64(pageSize)},
		bson.M{"$lookup": bson.M{"from": "vehicles", "localField": "vehicleId", "foreignField": "_id", "as": "vehicle"}},
		bson.M{"$unwind": "$vehicle"},
		bson.M{"$replaceRoot": bson.M{"newRoot": "$vehicle"}},
	}
	cur, err := s.favorites().Aggregate(ctx, pipeline)
	if err != nil {
		return nil, 0, err
	}
	defer cur.Close(ctx)
	out := make([]models.Vehicle, 0, pageSize)
	if err := cur.All(ctx, &out); err != nil {
		return nil, 0, err
	}
	return out, total, nil
}

// ---- Comments ----

type CommentView struct {
	ID        primitive.ObjectID  `bson:"_id" json:"id"`
	VehicleID primitive.ObjectID  `bson:"vehicleId" json:"vehicleId"`
	UserID    primitive.ObjectID  `bson:"userId" json:"userId"`
	ParentID  *primitive.ObjectID `bson:"parentCommentId,omitempty" json:"parentId,omitempty"`
	Body      string              `bson:"body" json:"body"`
	IsDeleted bool                `bson:"isDeleted" json:"isDeleted"`
	CreatedAt time.Time           `bson:"createdAt" json:"createdAt"`
	UpdatedAt time.Time           `bson:"updatedAt" json:"updatedAt"`
	Author    CommentAuthor       `bson:"author" json:"author"`
	Replies   []CommentView       `bson:"replies,omitempty" json:"replies,omitempty"`
}

var commentAuthorProjection = bson.M{
	"vehicleId": 1, "userId": 1, "parentCommentId": 1, "body": 1,
	"isDeleted": 1, "createdAt": 1, "updatedAt": 1,
	"author._id": 1, "author.name": 1, "author.avatarUrl": 1, "author.verified": 1,
}

type CommentAuthor struct {
	ID        primitive.ObjectID `bson:"_id" json:"id"`
	Name      string             `bson:"name" json:"name"`
	AvatarURL string             `bson:"avatarUrl" json:"avatarUrl,omitempty"`
	Verified  bool               `bson:"verified" json:"verified"`
}

func (s *Store) AddComment(ctx context.Context, c *models.Comment) error {
	now := time.Now().UTC()
	c.CreatedAt = now
	c.UpdatedAt = now
	res, err := s.comments().InsertOne(ctx, c)
	if err != nil {
		return err
	}
	c.ID = res.InsertedID.(primitive.ObjectID)
	return s.IncrementVehicleComments(ctx, c.VehicleID, 1)
}

func (s *Store) CommentByID(ctx context.Context, id primitive.ObjectID) (*models.Comment, error) {
	var c models.Comment
	if err := s.comments().FindOne(ctx, bson.M{"_id": id}).Decode(&c); err != nil {
		return nil, err
	}
	return &c, nil
}

func (s *Store) commentViews(ctx context.Context, filter bson.M, sortDir int, skip, limit int64, withAuthor bool) ([]CommentView, error) {
	pipeline := bson.A{bson.M{"$match": filter}, bson.M{"$sort": bson.M{"createdAt": sortDir}}}
	if skip > 0 {
		pipeline = append(pipeline, bson.M{"$skip": skip})
	}
	if limit > 0 {
		pipeline = append(pipeline, bson.M{"$limit": limit})
	}
	if withAuthor {
		pipeline = append(pipeline,
			bson.M{"$lookup": bson.M{"from": "users", "localField": "userId", "foreignField": "_id", "as": "author"}},
			bson.M{"$unwind": bson.M{"path": "$author", "preserveNullAndEmptyArrays": true}},
			bson.M{"$project": commentAuthorProjection},
		)
	}
	cur, err := s.comments().Aggregate(ctx, pipeline)
	if err != nil {
		return nil, err
	}
	defer cur.Close(ctx)
	out := make([]CommentView, 0, limit)
	if err := cur.All(ctx, &out); err != nil {
		return nil, err
	}
	return out, nil
}

func (s *Store) CommentViewByID(ctx context.Context, id primitive.ObjectID) (*CommentView, error) {
	items, err := s.commentViews(ctx, bson.M{"_id": id}, 1, 0, 1, true)
	if err != nil {
		return nil, err
	}
	if len(items) == 0 {
		return nil, mongo.ErrNoDocuments
	}
	return &items[0], nil
}

// ListComments returns one page of top-level comments. Their replies are
// attached (oldest first) so the client can render the thread in one request.
func (s *Store) ListComments(ctx context.Context, vehicleID primitive.ObjectID, page, pageSize int) ([]CommentView, int64, int64, error) {
	totalAll, err := s.comments().CountDocuments(ctx, bson.M{"vehicleId": vehicleID, "isDeleted": false})
	if err != nil {
		return nil, 0, 0, err
	}
	topFilter := bson.M{"vehicleId": vehicleID, "parentCommentId": bson.M{"$exists": false}, "isDeleted": false}
	totalTop, err := s.comments().CountDocuments(ctx, topFilter)
	if err != nil {
		return nil, 0, 0, err
	}
	items, err := s.commentViews(ctx, topFilter, -1, int64((page-1)*pageSize), int64(pageSize), true)
	if err != nil {
		return nil, 0, 0, err
	}
	if len(items) == 0 {
		return items, totalTop, totalAll, nil
	}
	ids := make([]primitive.ObjectID, 0, len(items))
	index := make(map[primitive.ObjectID]int, len(items))
	for i := range items {
		ids = append(ids, items[i].ID)
		index[items[i].ID] = i
	}
	replies, err := s.commentViews(ctx, bson.M{"parentCommentId": bson.M{"$in": ids}, "isDeleted": false}, 1, 0, 0, true)
	if err != nil {
		return nil, 0, 0, err
	}
	for i := range replies {
		if replies[i].ParentID == nil {
			continue
		}
		if at, ok := index[*replies[i].ParentID]; ok {
			items[at].Replies = append(items[at].Replies, replies[i])
		}
	}
	return items, totalTop, totalAll, nil
}

func (s *Store) UpdateCommentBody(ctx context.Context, id primitive.ObjectID, body string) (*CommentView, error) {
	_, err := s.comments().UpdateOne(ctx, bson.M{"_id": id, "isDeleted": false}, bson.M{"$set": bson.M{
		"body": body, "updatedAt": time.Now().UTC(),
	}})
	if err != nil {
		return nil, err
	}
	return s.CommentViewByID(ctx, id)
}

// SoftDeleteComment hides a comment (and, for a top-level comment, its whole
// reply thread) and keeps the stored row for moderation history.
func (s *Store) SoftDeleteComment(ctx context.Context, c *models.Comment) (int64, error) {
	filter := bson.M{"_id": c.ID}
	if c.ParentID == nil {
		filter = bson.M{"$or": bson.A{bson.M{"_id": c.ID}, bson.M{"parentCommentId": c.ID}}}
	}
	res, err := s.comments().UpdateMany(ctx, filter, bson.M{"$set": bson.M{
		"isDeleted": true, "body": "", "updatedAt": time.Now().UTC(),
	}})
	if err != nil {
		return 0, err
	}
	if res.ModifiedCount > 0 {
		_ = s.IncrementVehicleComments(ctx, c.VehicleID, -int(res.ModifiedCount))
	}
	return res.ModifiedCount, nil
}

// ---- Reports ----

func (s *Store) UpsertReport(ctx context.Context, r *models.Report) (bool, error) {
	r.CreatedAt = time.Now().UTC()
	r.Status = "open"
	res, err := s.reports().UpdateOne(ctx,
		bson.M{"reporterId": r.ReporterID, "targetType": r.TargetType, "targetId": r.TargetID, "status": "open"},
		bson.M{"$setOnInsert": r},
		options.Update().SetUpsert(true),
	)
	if err != nil {
		return false, err
	}
	return res.UpsertedCount > 0, nil
}

type ReportView struct {
	ID           primitive.ObjectID `json:"id"`
	TargetType   string             `json:"targetType"`
	TargetID     primitive.ObjectID `json:"targetId"`
	Reason       string             `json:"reason"`
	Status       string             `json:"status"`
	CreatedAt    time.Time          `json:"createdAt"`
	ReporterName string             `json:"reporterName"`
	Comment      *CommentView       `json:"comment,omitempty"`
	Vehicle      *models.Vehicle    `json:"vehicle,omitempty"`
}

func (s *Store) ListReports(ctx context.Context, status string, page, pageSize int) ([]ReportView, int64, error) {
	filter := bson.M{}
	if status != "" {
		filter["status"] = status
	}
	total, err := s.reports().CountDocuments(ctx, filter)
	if err != nil {
		return nil, 0, err
	}
	opts := paginate(page, pageSize).SetSort(bson.M{"createdAt": -1})
	cur, err := s.reports().Find(ctx, filter, opts)
	if err != nil {
		return nil, 0, err
	}
	defer cur.Close(ctx)
	rows := make([]models.Report, 0, pageSize)
	if err := cur.All(ctx, &rows); err != nil {
		return nil, 0, err
	}

	out := make([]ReportView, 0, len(rows))
	for _, r := range rows {
		view := ReportView{
			ID: r.ID, TargetType: r.TargetType, TargetID: r.TargetID,
			Reason: r.Reason, Status: r.Status, CreatedAt: r.CreatedAt,
		}
		if u, err := s.UserByID(ctx, r.ReporterID); err == nil {
			view.ReporterName = u.Name
		}
		switch r.TargetType {
		case "comment":
			if c, err := s.CommentViewByID(ctx, r.TargetID); err == nil {
				view.Comment = c
			}
		case "vehicle":
			if v, err := s.VehicleByID(ctx, r.TargetID); err == nil {
				view.Vehicle = v
			}
		}
		out = append(out, view)
	}
	return out, total, nil
}

func (s *Store) SetReportStatus(ctx context.Context, id primitive.ObjectID, status string) error {
	res, err := s.reports().UpdateOne(ctx, bson.M{"_id": id}, bson.M{"$set": bson.M{"status": status}})
	if err != nil {
		return err
	}
	if res.MatchedCount == 0 {
		return mongo.ErrNoDocuments
	}
	return nil
}

// HasRecentView reports whether the same viewer already produced a view inside
// the window, so refresh loops do not inflate the count.
func (s *Store) HasRecentView(ctx context.Context, vehicleID primitive.ObjectID, viewer primitive.ObjectID, ip string, since time.Time) (bool, error) {
	filter := bson.M{"vehicleId": vehicleID, "createdAt": bson.M{"$gte": since}}
	if viewer != primitive.NilObjectID {
		filter["userId"] = viewer
	} else if ip != "" {
		filter["ip"] = ip
	} else {
		return false, nil
	}
	n, err := s.views().CountDocuments(ctx, filter)
	return n > 0, err
}

// ---- Reviews ----

type ReviewView struct {
	ID        primitive.ObjectID `bson:"_id" json:"id"`
	SellerID  primitive.ObjectID `bson:"sellerId" json:"sellerId"`
	Rating    int                `bson:"rating" json:"rating"`
	Body      string             `bson:"body" json:"body"`
	CreatedAt time.Time          `bson:"createdAt" json:"createdAt"`
	Reviewer  CommentAuthor      `bson:"reviewer" json:"reviewer"`
}

type RatingSummary struct {
	Average float64 `bson:"average" json:"average"`
	Count   int64   `bson:"count" json:"count"`
}

func (s *Store) AddReview(ctx context.Context, r *models.Review) error {
	r.CreatedAt = time.Now().UTC()
	_, err := s.reviews().InsertOne(ctx, r)
	return err
}

func (s *Store) ListReviews(ctx context.Context, sellerID primitive.ObjectID, page, pageSize int) ([]ReviewView, int64, error) {
	total, err := s.reviews().CountDocuments(ctx, bson.M{"sellerId": sellerID})
	if err != nil {
		return nil, 0, err
	}
	pipeline := bson.A{
		bson.M{"$match": bson.M{"sellerId": sellerID}},
		bson.M{"$sort": bson.M{"createdAt": -1}},
		bson.M{"$skip": int64((page - 1) * pageSize)},
		bson.M{"$limit": int64(pageSize)},
		bson.M{"$lookup": bson.M{"from": "users", "localField": "reviewerId", "foreignField": "_id", "as": "reviewer"}},
		bson.M{"$unwind": "$reviewer"},
		bson.M{"$project": bson.M{
			"sellerId": 1, "rating": 1, "body": 1, "createdAt": 1,
			"reviewer._id": 1, "reviewer.name": 1, "reviewer.avatarUrl": 1, "reviewer.verified": 1,
		}},
	}
	cur, err := s.reviews().Aggregate(ctx, pipeline)
	if err != nil {
		return nil, 0, err
	}
	defer cur.Close(ctx)
	out := make([]ReviewView, 0, pageSize)
	if err := cur.All(ctx, &out); err != nil {
		return nil, 0, err
	}
	return out, total, nil
}

func (s *Store) RatingFor(ctx context.Context, sellerID primitive.ObjectID) (RatingSummary, error) {
	pipeline := bson.A{
		bson.M{"$match": bson.M{"sellerId": sellerID}},
		bson.M{"$group": bson.M{"_id": "$sellerId", "average": bson.M{"$avg": "$rating"}, "count": bson.M{"$sum": 1}}},
	}
	cur, err := s.reviews().Aggregate(ctx, pipeline)
	if err != nil {
		return RatingSummary{}, err
	}
	defer cur.Close(ctx)
	var rows []RatingSummary
	if err := cur.All(ctx, &rows); err != nil {
		return RatingSummary{}, err
	}
	if len(rows) == 0 {
		return RatingSummary{}, nil
	}
	return rows[0], nil
}

// ---- Views & contact events ----

func (s *Store) RecordView(ctx context.Context, v *models.VehicleView) error {
	v.CreatedAt = time.Now().UTC()
	_, err := s.views().InsertOne(ctx, v)
	return err
}

func (s *Store) RecordContact(ctx context.Context, e *models.ContactEvent) error {
	e.CreatedAt = time.Now().UTC()
	_, err := s.contacts().InsertOne(ctx, e)
	return err
}

var _ = options.Find
