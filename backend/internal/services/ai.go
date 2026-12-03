package services

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"
)

// ListingDraft is what the AI reads out of a pasted car advert. Zero values mean
// "not mentioned", so the admin can still fill the rest by hand.
type ListingDraft struct {
	Make         string `json:"make"`
	Model        string `json:"model"`
	Year         int    `json:"year"`
	Condition    string `json:"condition"`
	Fuel         string `json:"fuel"`
	Transmission string `json:"transmission"`
	MileageKm    int    `json:"mileageKm"`
	PriceRwf     int64  `json:"priceRwf"`
	Location     string `json:"location"`
	Description  string `json:"description"`
}

const listingPrompt = `You convert a car advert (often written in Kinyarwanda, English or French) into JSON for a car marketplace in Kigali, Rwanda.
Reply with JSON only, no markdown, using exactly these keys:
{"make":"","model":"","year":0,"condition":"used","fuel":"","transmission":"","mileageKm":0,"priceRwf":0,"location":"Kigali","description":""}

Rules:
- make: the brand alone (e.g. "Toyota"). model: the model alone (e.g. "Prius", "RAV4", "Honda Civic" written as make "Honda", model "Civic").
- year: 4-digit year, or 0 when the text has none.
- condition: "new" only when the text says brand new / zero km / nshya; otherwise "used".
- fuel: one of "Petrol", "Diesel", "Hybrid", "Electric", or "" when unknown.
- transmission: "Automatic", "Manual", or "" when unknown.
- mileageKm: number of kilometres, 0 when unknown.
- priceRwf: the asking price in Rwandan francs as an integer. "10,5M" or "10.5M" means 10500000. "5M" means 5000000. Ignore currency symbols in other currencies and 0 when no price is given.
- location: where the car is, default "Kigali".
- description: at most 240 characters of plain English. Use only facts present in the text; if the text gives no description of the car, write one short factual sentence (make, model, year, fuel, transmission, condition). Never invent mileage, features, price or documents that were not mentioned.`

// ParseListingDraft asks Gemini to read an advert into the Add-a-car fields.
func (s *Service) ParseListingDraft(ctx context.Context, text string) (*ListingDraft, error) {
	if s.Cfg.GeminiAPIKey == "" {
		return nil, ErrDisabled
	}
	text = strings.TrimSpace(text)
	if utf8.RuneCountInString(text) < 8 {
		return nil, ErrInvalid
	}
	if utf8.RuneCountInString(text) > 4000 {
		text = string([]rune(text)[:4000])
	}

	payload := map[string]any{
		"contents": []map[string]any{
			{
				"role": "user",
				"parts": []map[string]string{
					{"text": listingPrompt + "\n\nAdvert:\n" + text},
				},
			},
		},
		"generationConfig": map[string]any{
			"temperature":      0.2,
			"responseMimeType": "application/json",
		},
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}

	ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	url := fmt.Sprintf("https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent?key=%s", s.Cfg.GeminiModel, s.Cfg.GeminiAPIKey)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")

	client := &http.Client{Timeout: 20 * time.Second}
	res, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	if res.StatusCode >= 300 {
		return nil, fmt.Errorf("gemini %s: %s", res.Status, string(raw))
	}

	var reply struct {
		Candidates []struct {
			Content struct {
				Parts []struct {
					Text string `json:"text"`
				} `json:"parts"`
			} `json:"content"`
		} `json:"candidates"`
	}
	if err := json.Unmarshal(raw, &reply); err != nil {
		return nil, err
	}
	if len(reply.Candidates) == 0 || len(reply.Candidates[0].Content.Parts) == 0 {
		return nil, ErrInvalid
	}

	var draft ListingDraft
	if err := json.Unmarshal([]byte(stripJSONFence(reply.Candidates[0].Content.Parts[0].Text)), &draft); err != nil {
		return nil, ErrInvalid
	}
	return cleanDraft(draft), nil
}

// stripJSONFence removes a ```json wrapper some models add despite the request.
func stripJSONFence(text string) string {
	text = strings.TrimSpace(text)
	text = strings.TrimPrefix(text, "```json")
	text = strings.TrimPrefix(text, "```")
	text = strings.TrimSuffix(text, "```")
	return strings.TrimSpace(text)
}

// cleanDraft keeps only values the marketplace accepts, so a strange model reply
// can never publish nonsense.
func cleanDraft(d ListingDraft) *ListingDraft {
	out := &ListingDraft{
		Make:         strings.TrimSpace(d.Make),
		Model:        strings.TrimSpace(d.Model),
		Year:         d.Year,
		Condition:    strings.ToLower(strings.TrimSpace(d.Condition)),
		Fuel:         canonicalVehicleValue(d.Fuel, []string{"Petrol", "Diesel", "Hybrid", "Electric"}),
		Transmission: canonicalVehicleValue(d.Transmission, []string{"Automatic", "Manual"}),
		MileageKm:    d.MileageKm,
		PriceRwf:     d.PriceRwf,
		Location:     strings.TrimSpace(d.Location),
		Description:  strings.TrimSpace(d.Description),
	}
	if len([]rune(out.Make)) > 40 {
		out.Make = string([]rune(out.Make)[:40])
	}
	if len([]rune(out.Model)) > 60 {
		out.Model = string([]rune(out.Model)[:60])
	}
	if out.Year != 0 && (out.Year < 1950 || out.Year > 2100) {
		out.Year = 0
	}
	if out.Condition != "new" && out.Condition != "used" {
		out.Condition = "used"
	}
	if out.MileageKm < 0 || out.MileageKm > 2_000_000 {
		out.MileageKm = 0
	}
	if out.PriceRwf < 0 || out.PriceRwf > 10_000_000_000 {
		out.PriceRwf = 0
	}
	if out.Location == "" || len([]rune(out.Location)) > 60 {
		out.Location = "Kigali"
	}
	if utf8.RuneCountInString(out.Description) > 280 {
		out.Description = string([]rune(out.Description)[:280])
	}
	if out.Description == "" {
		out.Description = fallbackDescription(out)
	}
	return out
}

// canonicalVehicleValue matches a reply value case-insensitively to the list the
// marketplace stores, or returns "".
func canonicalVehicleValue(value string, allowed []string) string {
	value = strings.TrimSpace(value)
	for _, option := range allowed {
		if strings.EqualFold(value, option) {
			return option
		}
	}
	return ""
}

// fallbackDescription writes the short description the admin asked for when the
// advert text carries none.
func fallbackDescription(d *ListingDraft) string {
	bits := make([]string, 0, 6)
	if d.Year > 0 {
		bits = append(bits, fmt.Sprint(d.Year))
	}
	if d.Make != "" || d.Model != "" {
		bits = append(bits, strings.TrimSpace(d.Make+" "+d.Model))
	}
	if d.Fuel != "" {
		bits = append(bits, d.Fuel)
	}
	if d.Transmission != "" {
		bits = append(bits, d.Transmission)
	}
	if d.Condition == "new" {
		bits = append(bits, "brand new")
	}
	if len(bits) == 0 {
		return "Car for sale in Kigali. Contact the team for details."
	}
	return strings.Join(bits, " · ") + ". Available now in Kigali."
}
