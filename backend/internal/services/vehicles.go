package services

import (
	"context"
	"errors"
	"log"
	"strings"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"

	"github.com/kigalicarstrader/backend/internal/models"
	"github.com/kigalicarstrader/backend/internal/repositories"
)

type VehicleInput struct {
	Make         string         `json:"make"`
	Model        string         `json:"model"`
	Year         int            `json:"year"`
	PriceRwf     int64          `json:"priceRwf"`
	Condition    string         `json:"condition"`
	Fuel         string         `json:"fuel"`
	Transmission string         `json:"transmission"`
	MileageKm    int            `json:"mileageKm"`
	Engine       string         `json:"engine"`
	Color        string         `json:"color"`
	BodyType     string         `json:"bodyType"`
	Description  string         `json:"description"`
	Location     string         `json:"location"`
	Images       []models.Image `json:"images"`
	Featured     *bool          `json:"featured,omitempty"`
}

func (in *VehicleInput) validate() error {
	in.Make = strings.TrimSpace(in.Make)
	in.Model = strings.TrimSpace(in.Model)
	// The collection schema caps both at 60 characters. The brand field is free
	// text, so a longer name would be rejected by MongoDB and reach the browser
	// as a 500 instead of a validation message.
	if len([]rune(in.Make)) > 60 || len([]rune(in.Model)) > 60 {
		return ErrInvalid
	}
	// Every detail is optional: a listing can be published from photos alone.
	// A listing with no photo would show an empty card, so one image is required.
	if len(in.Images) == 0 {
		return ErrInvalid
	}
	// Year and price are optional: 0 means "not specified" and puts
	// "Price on request" on the listing.
	if in.Year != 0 && (in.Year < 1950 || in.Year > 2100) {
		return ErrInvalid
	}
	if in.PriceRwf < 0 {
		return ErrInvalid
	}
	if in.Condition != "new" && in.Condition != "used" {
		return ErrInvalid
	}
	if len(in.Images) > 20 {
		return ErrInvalid
	}
	for _, img := range in.Images {
		if !validImageURL(img.URL) {
			return ErrInvalid
		}
	}
	if in.Description != "" && len(in.Description) > 2000 {
		return ErrInvalid
	}
	return nil
}

type VehicleDetail struct {
	Vehicle    models.Vehicle             `json:"vehicle"`
	Seller     models.PublicUser          `json:"seller"`
	Rating     repositories.RatingSummary `json:"rating"`
	IsFavorite bool                       `json:"isFavorite"`
}

func (s *Service) ListVehicles(ctx context.Context, f repositories.VehicleFilter, viewer primitive.ObjectID) ([]models.Vehicle, int64, error) {
	// The search term becomes a regular expression, so an over-long value would
	// be an expensive scan on every request; the UI never sends more than this.
	if f.Q = strings.TrimSpace(f.Q); len([]rune(f.Q)) > 60 {
		f.Q = string([]rune(f.Q)[:60])
	}
	// Public browsing only shows live listings. A seller listing their own cars
	// (no status filter, scoped to a seller) must still see sold and hidden ones.
	if f.Status == "" && f.SellerID == primitive.NilObjectID {
		f.Status = models.StatusActive
	}
	if f.Page < 1 {
		f.Page = 1
	}
	if f.PageSize < 1 || f.PageSize > 48 {
		f.PageSize = 12
	}
	items, total, err := s.Store.ListVehicles(ctx, f)
	if err != nil {
		return nil, 0, err
	}
	if viewer != primitive.NilObjectID && len(items) > 0 {
		ids := make([]primitive.ObjectID, 0, len(items))
		for i := range items {
			ids = append(ids, items[i].ID)
		}
		if favored, err := s.Store.FavoriteVehicleIDs(ctx, viewer, ids); err == nil {
			for i := range items {
				items[i].IsFavorite = favored[items[i].ID]
			}
		}
	}
	return items, total, nil
}

func (s *Service) MyVehicles(ctx context.Context, sellerID primitive.ObjectID, page, pageSize int) ([]models.Vehicle, int64, error) {
	return s.Store.ListVehicles(ctx, repositories.VehicleFilter{
		SellerID: sellerID,
		Page:     page,
		PageSize: pageSize,
		Sort:     repositories.SortNewest,
	})
}

func (s *Service) VehicleDetail(ctx context.Context, id primitive.ObjectID, viewer primitive.ObjectID) (*VehicleDetail, error) {
	v, err := s.Store.VehicleByID(ctx, id)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return nil, ErrNotFound
		}
		return nil, err
	}
	seller, err := s.Store.UserByID(ctx, v.SellerID)
	if err != nil && err != mongo.ErrNoDocuments {
		return nil, err
	}

	detail := &VehicleDetail{Vehicle: *v}
	if seller != nil {
		detail.Seller = seller.ToPublicListing()
	}
	if rating, err := s.Store.RatingFor(ctx, v.SellerID); err == nil {
		detail.Rating = rating
	}
	if viewer != primitive.NilObjectID {
		if fav, err := s.Store.IsFavorite(ctx, viewer, v.ID); err == nil {
			detail.IsFavorite = fav
		}
	}
	return detail, nil
}

func (s *Service) CreateVehicle(ctx context.Context, sellerID primitive.ObjectID, in VehicleInput) (*models.Vehicle, error) {
	if err := in.validate(); err != nil {
		return nil, err
	}
	seller, err := s.Store.UserByID(ctx, sellerID)
	if err != nil {
		if errors.Is(err, mongo.ErrNoDocuments) {
			return nil, ErrNotFound
		}
		// A database failure is not a missing seller: returning ErrNotFound
		// here would answer 404 and hide the real cause from the logs.
		return nil, err
	}
	expires := time.Now().UTC().AddDate(0, 0, 60)
	v := &models.Vehicle{
		SellerID:     sellerID,
		Make:         in.Make,
		Model:        in.Model,
		Year:         in.Year,
		PriceRwf:     in.PriceRwf,
		Condition:    in.Condition,
		Fuel:         in.Fuel,
		Transmission: in.Transmission,
		MileageKm:    in.MileageKm,
		Engine:       in.Engine,
		Color:        in.Color,
		BodyType:     in.BodyType,
		Description:  in.Description,
		Location:     defaultString(in.Location, "Kigali"),
		Images:       in.Images,
		Status:       models.StatusActive,
		Featured:     seller.Role == models.RoleAdmin && in.Featured != nil && *in.Featured,
		ExpiresAt:    &expires,
	}
	if err := s.Store.CreateVehicle(ctx, v); err != nil {
		return nil, err
	}
	// Notify matching users after the write has succeeded.
	s.enqueueFanout(v)
	return v, nil
}

func (s *Service) UpdateVehicle(ctx context.Context, id, sellerID primitive.ObjectID, in VehicleInput) (*models.Vehicle, error) {
	if err := in.validate(); err != nil {
		return nil, err
	}
	previous, _ := s.Store.VehicleByID(ctx, id)
	update := bson.M{
		"make": in.Make, "model": in.Model, "year": in.Year, "priceRwf": in.PriceRwf,
		"condition": in.Condition, "fuel": in.Fuel, "transmission": in.Transmission,
		"mileageKm": in.MileageKm, "engine": in.Engine, "color": in.Color,
		"bodyType": in.BodyType, "description": in.Description,
		"location": defaultString(in.Location, "Kigali"), "images": in.Images,
		// Editing a listing keeps it live, which is what the expiry reminder
		// tells sellers to do.
		"expiresAt": time.Now().UTC().AddDate(0, 0, 60),
	}
	v, err := s.Store.UpdateVehicle(ctx, id, sellerID, update)
	if err == mongo.ErrNoDocuments {
		if _, findErr := s.Store.VehicleByID(ctx, id); findErr == nil {
			return nil, ErrForbidden
		}
		return nil, ErrNotFound
	}
	if err == nil && previous != nil && v.PriceRwf < previous.PriceRwf {
		s.enqueuePriceDrop(v, previous.PriceRwf)
	}
	if err == nil {
		// Photos the seller took off while editing are no longer part of the
		// listing; delete them so the bucket does not keep them forever.
		s.deleteDroppedImages(id, previous, in.Images)
	}
	return v, err
}

// removedImageIDs returns the stored photos that were on the listing before an
// edit and are gone after it. Photos without a storage id are ignored, and an
// id that appears twice is only deleted once.
func removedImageIDs(previous, next []models.Image) []string {
	if len(previous) == 0 {
		return nil
	}
	kept := make(map[string]struct{}, len(next))
	for _, img := range next {
		if img.PublicID != "" {
			kept[img.PublicID] = struct{}{}
		}
	}
	seen := make(map[string]struct{}, len(previous))
	dropped := make([]string, 0, len(previous))
	for _, img := range previous {
		if img.PublicID == "" {
			continue
		}
		if _, ok := kept[img.PublicID]; ok {
			continue
		}
		if _, ok := seen[img.PublicID]; ok {
			continue
		}
		seen[img.PublicID] = struct{}{}
		dropped = append(dropped, img.PublicID)
	}
	return dropped
}

// deleteDroppedImages removes photos an edit took off a listing. The deletes go
// through the background queue: they stay off the response path, they are
// bounded like other background work, and the queue drains them on shutdown so
// a restart does not leave the objects behind.
func (s *Service) deleteDroppedImages(vehicleID primitive.ObjectID, previous *models.Vehicle, next []models.Image) {
	if previous == nil {
		return
	}
	for _, publicID := range removedImageIDs(previous.Images, next) {
		s.enqueueUploadDelete(publicID, "vehicle "+vehicleID.Hex())
	}
}

func (s *Service) DeleteVehicle(ctx context.Context, id, sellerID primitive.ObjectID) error {
	v, err := s.Store.DeleteVehicle(ctx, id, sellerID)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			if _, findErr := s.Store.VehicleByID(ctx, id); findErr == nil {
				return ErrForbidden
			}
			return ErrNotFound
		}
		return err
	}
	// Photos live in storage as well: remove each asset so a deleted listing
	// leaves nothing behind. The deletes go through the background queue: a
	// slow bucket must not hold the response open, and when the request's
	// deadline expires halfway through the loop the remaining photos still get
	// removed instead of being skipped.
	for _, img := range v.Images {
		s.enqueueUploadDelete(img.PublicID, "vehicle "+id.Hex())
	}
	// The listing is already gone; clean the rows that referenced it without
	// failing the request, but leave a trace when that cleanup breaks.
	cleanupCtx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	if err := s.Store.DeleteVehicleDependents(cleanupCtx, id); err != nil {
		log.Printf("delete vehicle dependents %s: %v", id.Hex(), err)
	}
	return nil
}

func (s *Service) MarkSold(ctx context.Context, id, sellerID primitive.ObjectID, sold bool) (*models.Vehicle, error) {
	status := models.StatusActive
	if sold {
		status = models.StatusSold
	}
	owner, err := s.Store.VehicleOwner(ctx, id)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return nil, ErrNotFound
		}
		return nil, err
	}
	if owner != sellerID {
		return nil, ErrForbidden
	}
	return s.Store.SetVehicleStatus(ctx, id, status)
}

// TrackView records a listing view on the background queue. Counting a view used
// to cost four MongoDB round trips before the page could be answered, which is
// what made a popular listing collapse when many people opened it at once.
func (s *Service) TrackView(vehicleID primitive.ObjectID, viewer primitive.ObjectID, ip string) {
	s.Queue.Submit(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		defer cancel()
		s.RecordView(ctx, vehicleID, viewer, ip)
	})
}

// enqueueFanout keeps new-listing notifications off the request path and bounded.
func (s *Service) enqueueFanout(v *models.Vehicle) {
	if !s.Queue.Submit(func() { s.FanoutNewVehicle(v) }) {
		log.Printf("notifications: backlog full, skipped fan-out for vehicle %s", v.ID.Hex())
	}
}

func (s *Service) enqueuePriceDrop(v *models.Vehicle, oldPrice int64) {
	if !s.Queue.Submit(func() { s.NotifyPriceDrop(v, oldPrice) }) {
		log.Printf("notifications: backlog full, skipped price drop for vehicle %s", v.ID.Hex())
	}
}

func (s *Service) RecordView(ctx context.Context, vehicleID primitive.ObjectID, viewer primitive.ObjectID, ip string) {
	owner, err := s.Store.VehicleOwner(ctx, vehicleID)
	if err != nil {
		return
	}
	// Sellers browsing their own listing are not genuine buyer views.
	if viewer != primitive.NilObjectID && viewer == owner {
		return
	}
	if seen, err := s.Store.HasRecentView(ctx, vehicleID, viewer, ip, time.Now().UTC().Add(-6*time.Hour)); err == nil && seen {
		return
	}
	view := &models.VehicleView{VehicleID: vehicleID, IP: ip}
	if viewer != primitive.NilObjectID {
		view.UserID = &viewer
	}
	_ = s.Store.RecordView(ctx, view)
	_ = s.Store.IncrementVehicleViews(ctx, vehicleID)
}

func (s *Service) RecordContact(ctx context.Context, vehicleID primitive.ObjectID, viewer primitive.ObjectID, channel string) error {
	if channel != "call" && channel != "whatsapp" {
		return ErrInvalid
	}
	if _, err := s.Store.VehicleByID(ctx, vehicleID); err != nil {
		if err == mongo.ErrNoDocuments {
			return ErrNotFound
		}
		return err
	}
	event := &models.ContactEvent{VehicleID: vehicleID, Channel: channel}
	if viewer != primitive.NilObjectID {
		event.UserID = &viewer
	}
	return s.Store.RecordContact(ctx, event)
}

// validImageURL accepts an absolute https URL (Cloudinary) or a site-relative
// path such as /images/rav4-white.jpg, which is what the demo seed stores.
func validImageURL(raw string) bool {
	u := strings.TrimSpace(raw)
	if u == "" {
		return false
	}
	if strings.HasPrefix(u, "https://") {
		return true
	}
	// Single leading slash only: "//host" is protocol-relative and "javascript:"
	// or any other scheme must never be stored as an image.
	return strings.HasPrefix(u, "/") && !strings.HasPrefix(u, "//")
}

func defaultString(v, fallback string) string {
	if strings.TrimSpace(v) == "" {
		return fallback
	}
	return strings.TrimSpace(v)
}
