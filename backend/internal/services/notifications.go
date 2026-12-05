package services

import (
	"context"
	"strings"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"

	"github.com/kigalicarstrader/backend/internal/models"
	"github.com/kigalicarstrader/backend/internal/repositories"
)

// prefEnabled maps an event type onto the user's notification switches.
func prefEnabled(t string, p models.NotificationPreferences) bool {
	switch t {
	case "new_vehicle":
		return p.NewListings
	case "saved_search":
		return p.SavedSearches
	case "comment", "reply", "review":
		return p.Comments
	case "price_drop":
		return p.PriceDrops
	case "account_verified", "security":
		return p.AccountSecurity
	default:
		// Favourites, reports and listing moderation are car interactions.
		return p.Favorites
	}
}

// dedupeFilter identifies the business event a notification belongs to. When it
// is known, the same event can never be stored twice for one recipient.
func dedupeFilter(userID primitive.ObjectID, n models.Notification) bson.M {
	f := bson.M{"userId": userID, "type": n.Type}
	keyed := false
	if n.VehicleID != nil {
		f["vehicleId"] = *n.VehicleID
		keyed = true
	}
	if n.CommentID != nil {
		f["commentId"] = *n.CommentID
		keyed = true
	}
	if !keyed {
		return nil
	}
	return f
}

// notify persists a notification, respecting preferences and de-duplication,
// then pushes it to the connected user. Persistence always happens first so an
// offline user still receives it on return.
func (s *Service) notify(ctx context.Context, userID primitive.ObjectID, n models.Notification) {
	if n.ActorID != nil && *n.ActorID == userID {
		return
	}
	u, err := s.Store.UserByID(ctx, userID)
	if err != nil {
		return
	}
	prefs := u.NotificationPrefs
	if !u.NotificationPrefsConfigured {
		prefs = models.DefaultNotificationPreferences()
	}
	if !prefEnabled(n.Type, prefs) {
		return
	}
	if filter := dedupeFilter(userID, n); filter != nil {
		if exists, err := s.Store.NotificationExists(ctx, filter); err != nil || exists {
			return
		}
	}
	n.UserID = userID
	if err := s.Store.CreateNotification(ctx, &n); err != nil {
		return
	}
	if s.Notifier != nil {
		s.Notifier.SendToUser(userID.Hex(), map[string]interface{}{
			"type":    "notification",
			"payload": n,
		})
	}
}

// FanoutNewVehicle notifies opted-in users and matching saved searches. It runs
// in the background because the audience can be large.
func (s *Service) FanoutNewVehicle(v *models.Vehicle) {
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()

	sellerName := ""
	if seller, err := s.Store.UserByID(ctx, v.SellerID); err == nil {
		sellerName = seller.Name
	}
	body := ""
	if len(v.Images) > 0 {
		body = v.Images[0].URL
	}
	title := "New listing: " + v.Make + " " + v.Model
	message := sellerName + " just listed a " + v.Make + " " + v.Model + " for sale in Kigali."

	makeEvent := func(t string, recipientTitled string) models.Notification {
		vehicleID := v.ID
		return models.Notification{
			Type: t, Title: recipientTitled, Body: message,
			VehicleID: &vehicleID, Data: map[string]interface{}{"make": v.Make, "model": v.Model, "image": body, "sellerName": sellerName},
		}
	}

	sent := make(map[primitive.ObjectID]bool)
	users, err := s.Store.UsersWithNewListingAlerts(ctx)
	if err == nil {
		for _, u := range users {
			if u.ID == v.SellerID {
				continue
			}
			sent[u.ID] = true
			s.notify(ctx, u.ID, makeEvent("new_vehicle", title))
		}
	}

	searches, err := s.Store.AllSavedSearches(ctx)
	if err != nil {
		return
	}
	for _, search := range searches {
		if search.UserID == v.SellerID || sent[search.UserID] {
			continue
		}
		if !SavedSearchMatches(search.Params, v) {
			continue
		}
		// A saved-search hit is its own event type so the saved-search
		// preference (not the new-listing switch) decides delivery.
		s.notify(ctx, search.UserID, makeEvent("saved_search", "New car matches “"+search.Name+"”"))
	}
}

// NotifyPriceDrop alerts everyone who saved the car that the price fell.
func (s *Service) NotifyPriceDrop(v *models.Vehicle, oldPrice int64) {
	if oldPrice <= 0 || v.PriceRwf >= oldPrice {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	vehicleID := v.ID
	for _, userID := range s.favoriteUsers(ctx, vehicleID) {
		s.notify(ctx, userID, models.Notification{
			Type:      "price_drop",
			Title:     "Price drop: " + v.Make + " " + v.Model,
			Body:      "The price is now lower on a car you saved.",
			VehicleID: &vehicleID,
			Data:      map[string]interface{}{"oldPrice": oldPrice, "newPrice": v.PriceRwf},
		})
	}
}

func (s *Service) favoriteUsers(ctx context.Context, vehicleID primitive.ObjectID) []primitive.ObjectID {
	ids, err := s.Store.FavoriteUserIDs(ctx, vehicleID)
	if err != nil {
		return nil
	}
	return ids
}

// NotifyExpiringVehicles warns sellers a few days before a listing expires.
func (s *Service) NotifyExpiringVehicles(ctx context.Context) error {
	now := time.Now().UTC()
	vehicles, err := s.Store.VehiclesExpiringBefore(ctx, now, now.Add(72*time.Hour))
	if err != nil {
		return err
	}
	for i := range vehicles {
		v := vehicles[i]
		vehicleID := v.ID
		s.notify(ctx, v.SellerID, models.Notification{
			Type:      "listing_expiring",
			Title:     "Your listing is about to expire",
			Body:      v.Make + " " + v.Model + " will expire soon. Update it to keep it live.",
			VehicleID: &vehicleID,
		})
	}
	return nil
}

func (s *Service) NotificationPreferences(ctx context.Context, userID primitive.ObjectID) (models.NotificationPreferences, error) {
	u, err := s.Store.UserByID(ctx, userID)
	if err != nil {
		return models.NotificationPreferences{}, err
	}
	if !u.NotificationPrefsConfigured {
		return models.DefaultNotificationPreferences(), nil
	}
	return u.NotificationPrefs, nil
}

func (s *Service) UpdateNotificationPreferences(ctx context.Context, userID primitive.ObjectID, prefs models.NotificationPreferences) (models.NotificationPreferences, error) {
	_, err := s.Store.UpdateUser(ctx, userID, bson.M{
		"notificationPreferences":     prefs,
		"notificationPrefsConfigured": true,
	})
	if err != nil {
		return models.NotificationPreferences{}, err
	}
	return prefs, nil
}

// SavedSearchMatches compares a stored filter set with a newly listed car.
func SavedSearchMatches(params map[string]string, v *models.Vehicle) bool {
	field := func(key string) string { return strings.ToLower(strings.TrimSpace(params[key])) }
	has := func(key, value string) bool {
		want := field(key)
		return want == "" || strings.EqualFold(strings.TrimSpace(value), want)
	}
	if !has("make", v.Make) || !has("condition", v.Condition) || !has("fuel", v.Fuel) {
		return false
	}
	if !has("transmission", v.Transmission) || !has("bodyType", v.BodyType) || !has("location", v.Location) {
		return false
	}
	if model := field("model"); model != "" && !strings.Contains(strings.ToLower(v.Model), model) {
		return false
	}
	if year := field("year"); year != "" && year != "0" {
		if year != strings.TrimSpace(itoa(v.Year)) {
			return false
		}
	}
	if q := field("q"); q != "" {
		haystack := strings.ToLower(v.Make + " " + v.Model + " " + v.Description)
		if !strings.Contains(haystack, q) {
			return false
		}
	}
	if min := int64Param(params["minPrice"]); min > 0 && v.PriceRwf < min {
		return false
	}
	if max := int64Param(params["maxPrice"]); max > 0 && v.PriceRwf > max {
		return false
	}
	return true
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	var buf [12]byte
	i := len(buf)
	for n > 0 {
		i--
		buf[i] = byte('0' + n%10)
		n /= 10
	}
	return string(buf[i:])
}

func int64Param(raw string) int64 {
	var out int64
	for _, r := range strings.TrimSpace(raw) {
		if r < '0' || r > '9' {
			return 0
		}
		out = out*10 + int64(r-'0')
	}
	return out
}

var savedSearchKeys = map[string]bool{
	"q": true, "make": true, "model": true, "condition": true, "fuel": true,
	"transmission": true, "bodyType": true, "location": true, "year": true,
	"minPrice": true, "maxPrice": true,
	// A saved search keeps the order it was saved with. Ordering does not
	// change which cars match, so the new-listing fan-out ignores it.
	"sort": true,
}

var savedSearchSorts = map[string]bool{
	"newest": true, "price_asc": true, "price_desc": true, "views": true,
}

func (s *Service) SavedSearches(ctx context.Context, userID primitive.ObjectID) ([]models.SavedSearch, error) {
	return s.Store.ListSavedSearches(ctx, userID)
}

func (s *Service) CreateSavedSearch(ctx context.Context, userID primitive.ObjectID, name string, params map[string]string) (*models.SavedSearch, error) {
	name = strings.TrimSpace(name)
	if name == "" || len([]rune(name)) > 60 {
		return nil, ErrInvalid
	}
	clean := make(map[string]string, len(params))
	for k, v := range params {
		if !savedSearchKeys[k] {
			continue
		}
		v = strings.TrimSpace(v)
		if k == "sort" && !savedSearchSorts[v] {
			continue
		}
		if v != "" {
			clean[k] = v
		}
	}
	if len(clean) == 0 {
		return nil, ErrInvalid
	}
	count, err := s.Store.CountSavedSearches(ctx, userID)
	if err != nil {
		return nil, err
	}
	if count >= 20 {
		return nil, ErrConflict
	}
	search := &models.SavedSearch{UserID: userID, Name: name, Params: clean}
	if err := s.Store.CreateSavedSearch(ctx, search); err != nil {
		return nil, err
	}
	return search, nil
}

func (s *Service) DeleteSavedSearch(ctx context.Context, userID, id primitive.ObjectID) error {
	ok, err := s.Store.DeleteSavedSearch(ctx, id, userID)
	if err != nil {
		return err
	}
	if !ok {
		return ErrNotFound
	}
	return nil
}

func (s *Service) Notifications(ctx context.Context, userID primitive.ObjectID, page, pageSize int, unreadOnly bool) ([]models.Notification, int64, error) {
	return s.Store.ListNotifications(ctx, userID, page, pageSize, unreadOnly)
}

// UnreadCounts is what the header badge reads.
func (s *Service) UnreadCounts(ctx context.Context, userID primitive.ObjectID) (int64, error) {
	return s.Store.UnreadNotificationCount(ctx, userID)
}

func (s *Service) MarkNotificationRead(ctx context.Context, id, userID primitive.ObjectID) error {
	return s.Store.MarkNotificationRead(ctx, id, userID)
}

func (s *Service) MarkAllNotificationsRead(ctx context.Context, userID primitive.ObjectID) (int64, error) {
	return s.Store.MarkAllNotificationsRead(ctx, userID)
}

func (s *Service) DeleteNotification(ctx context.Context, id, userID primitive.ObjectID) (bool, error) {
	return s.Store.DeleteNotification(ctx, id, userID)
}

func (s *Service) AnalyticsOverview(ctx context.Context, sellerID primitive.ObjectID, days int) (repositories.OverviewStats, []repositories.TrendPoint, *repositories.TopVehicle, error) {
	if days <= 0 || days > 365 {
		days = 30
	}
	return s.Store.SellerOverview(ctx, sellerID, days)
}

func (s *Service) VehicleAnalytics(ctx context.Context, vehicleID primitive.ObjectID, days int) (repositories.OverviewStats, []repositories.TrendPoint, error) {
	if days <= 0 || days > 365 {
		days = 30
	}
	return s.Store.VehicleAnalytics(ctx, vehicleID, days)
}

func (s *Service) AdminDashboard(ctx context.Context) (repositories.AdminDashboard, error) {
	return s.Store.AdminDashboard(ctx)
}

func (s *Service) AdminUsers(ctx context.Context, page, pageSize int, q string) ([]models.User, int64, error) {
	return s.Store.ListUsers(ctx, page, pageSize, q)
}

func (s *Service) AdminVehicles(ctx context.Context, page, pageSize int, status, q string) ([]models.Vehicle, int64, error) {
	return s.Store.ListVehicles(ctx, repositories.VehicleFilter{
		Status: status, Q: q, Page: page, PageSize: pageSize, Sort: repositories.SortNewest,
	})
}

func (s *Service) AdminSetVehicleStatus(ctx context.Context, adminID, vehicleID primitive.ObjectID, status string) (*models.Vehicle, error) {
	switch status {
	case models.StatusActive, models.StatusSold, models.StatusHidden, models.StatusPending:
	default:
		return nil, ErrInvalid
	}
	v, err := s.Store.SetVehicleStatus(ctx, vehicleID, status)
	if err != nil {
		return nil, ErrNotFound
	}
	_ = s.Store.LogAdminAction(ctx, &models.AdminAction{
		AdminID:    adminID,
		Action:     "vehicle.status_changed",
		TargetType: "vehicle",
		TargetID:   vehicleID,
		Metadata:   map[string]interface{}{"status": status},
	})
	titles := map[string]string{
		models.StatusActive:  "Your listing was approved",
		models.StatusHidden:  "Your listing was hidden",
		models.StatusSold:    "Your listing was marked sold",
		models.StatusPending: "Your listing needs review",
	}
	if title, ok := titles[status]; ok {
		actor := adminID
		vid := v.ID
		s.notify(ctx, v.SellerID, models.Notification{
			Type:      "listing_" + status,
			Title:     title,
			Body:      v.Make + " " + v.Model,
			ActorID:   &actor,
			VehicleID: &vid,
		})
	}
	return v, nil
}

// AdminSetUserVerified records a verification change and tells the account.
func (s *Service) AdminSetUserVerified(ctx context.Context, adminID, userID primitive.ObjectID, verified bool) (*models.User, error) {
	u, err := s.Store.UpdateUser(ctx, userID, bson.M{"verified": verified})
	if err != nil {
		return nil, ErrNotFound
	}
	action := "verified"
	if !verified {
		action = "unverified"
	}
	_ = s.Store.LogAdminAction(ctx, &models.AdminAction{
		AdminID: adminID, Action: "user." + action, TargetType: "user", TargetID: userID,
	})
	actor := adminID
	s.notify(ctx, userID, models.Notification{
		Type:    "account_verified",
		Title:   "Your account verification changed",
		Body:    "Your account is now " + action + ".",
		ActorID: &actor,
	})
	return u, nil
}
