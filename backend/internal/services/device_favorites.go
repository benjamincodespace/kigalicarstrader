package services

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"time"
)

// MaxDeviceFavorites is how many cars one browser can keep saved. The browser
// applies the same cap, so a list page never draws more than it expects.
const MaxDeviceFavorites = 120

// ErrFavoriteVehicle means the card sent by the browser cannot be stored: it is
// missing the id and the listing detail the saved-cars page draws.
var ErrFavoriteVehicle = errors.New("invalid favorite vehicle")

// DeviceFavoriteView is what the browser receives for one saved car.
type DeviceFavoriteView struct {
	Vehicle json.RawMessage `json:"vehicle"`
	At      string          `json:"at"`
}

// ListDeviceFavorites returns one browser's saved cars, newest first.
func (s *Service) ListDeviceFavorites(ctx context.Context, deviceID string) ([]DeviceFavoriteView, error) {
	if !ValidDeviceID(deviceID) {
		return []DeviceFavoriteView{}, nil
	}
	saved, err := s.Store.ListDeviceFavorites(ctx, deviceID, MaxDeviceFavorites)
	if err != nil {
		return nil, err
	}
	views := make([]DeviceFavoriteView, 0, len(saved))
	for _, row := range saved {
		// A snapshot written by an older build may not be readable any more;
		// skip it rather than failing the whole list.
		if !json.Valid([]byte(row.VehicleJSON)) {
			continue
		}
		views = append(views, DeviceFavoriteView{
			Vehicle: json.RawMessage(row.VehicleJSON),
			At:      row.CreatedAt.UTC().Format(time.RFC3339Nano),
		})
	}
	return views, nil
}

// SaveDeviceFavorite stores the card, or refreshes it and moves it to the top.
func (s *Service) SaveDeviceFavorite(ctx context.Context, deviceID string, raw json.RawMessage) error {
	if !ValidDeviceID(deviceID) {
		return ErrFavoriteVehicle
	}
	vehicleJSON, vehicleID, err := normalizeFavoriteVehicle(raw)
	if err != nil {
		return err
	}
	return s.Store.UpsertDeviceFavorite(ctx, deviceID, vehicleID, vehicleJSON, time.Now().UTC())
}

// RemoveDeviceFavorite reports whether the car was saved for this browser.
func (s *Service) RemoveDeviceFavorite(ctx context.Context, deviceID, vehicleID string) (bool, error) {
	if !ValidDeviceID(deviceID) || strings.TrimSpace(vehicleID) == "" {
		return false, nil
	}
	return s.Store.RemoveDeviceFavorite(ctx, deviceID, strings.TrimSpace(vehicleID))
}

// normalizeFavoriteVehicle checks the fields /favorites needs and returns the
// compacted snapshot plus its id. Only the fields the card draws are required:
// everything else the listing sends is kept as it arrived.
func normalizeFavoriteVehicle(raw json.RawMessage) (string, string, error) {
	if len(raw) == 0 {
		return "", "", ErrFavoriteVehicle
	}
	var card map[string]json.RawMessage
	if err := json.Unmarshal(raw, &card); err != nil || card == nil {
		return "", "", ErrFavoriteVehicle
	}

	id, ok := favoriteString(card, "id", 120)
	if !ok {
		return "", "", ErrFavoriteVehicle
	}
	if _, ok := favoriteString(card, "make", 120); !ok {
		return "", "", ErrFavoriteVehicle
	}
	if _, ok := favoriteString(card, "model", 120); !ok {
		return "", "", ErrFavoriteVehicle
	}
	if _, ok := favoriteNumber(card, "year"); !ok {
		return "", "", ErrFavoriteVehicle
	}
	if _, ok := favoriteNumber(card, "priceRwf"); !ok {
		return "", "", ErrFavoriteVehicle
	}
	var images []json.RawMessage
	if err := json.Unmarshal(card["images"], &images); err != nil || images == nil {
		return "", "", ErrFavoriteVehicle
	}

	compact, err := json.Marshal(card)
	if err != nil || len(compact) > 64<<10 {
		return "", "", ErrFavoriteVehicle
	}
	return string(compact), id, nil
}

func favoriteString(card map[string]json.RawMessage, key string, max int) (string, bool) {
	raw, ok := card[key]
	if !ok {
		return "", false
	}
	var value string
	if err := json.Unmarshal(raw, &value); err != nil {
		return "", false
	}
	value = strings.TrimSpace(value)
	if value == "" || len(value) > max {
		return "", false
	}
	return value, true
}

func favoriteNumber(card map[string]json.RawMessage, key string) (float64, bool) {
	raw, ok := card[key]
	if !ok {
		return 0, false
	}
	var value float64
	if err := json.Unmarshal(raw, &value); err != nil {
		return 0, false
	}
	if value != value || value > 1e15 || value < -1e15 {
		return 0, false
	}
	return value, true
}

// ValidDeviceID accepts only the uuid the API itself mints, so one browser can
// never read or write another browser's list by sending a made-up id.
func ValidDeviceID(id string) bool {
	if len(id) != 36 {
		return false
	}
	for i, r := range id {
		switch i {
		case 8, 13, 18, 23:
			if r != '-' {
				return false
			}
		default:
			if !(r >= '0' && r <= '9') && !(r >= 'a' && r <= 'f') {
				return false
			}
		}
	}
	return true
}
