package services

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"hash/fnv"
	"io"
	"log"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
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
- description: at most 240 characters, written in the same language as the advert: a Kinyarwanda advert gets a Kinyarwanda description, a French advert French, an English advert English. Never translate the advert into another language. Use only facts present in the text; if the text gives no description of the car, write one short factual sentence (make, model, year, fuel, transmission, condition). Never invent mileage, features, price or documents that were not mentioned. Always return a non-empty description.`

// GeminiError is a reply Google refused, kept small enough to show the admin:
// the model and status explain a wrong GEMINI_MODEL without exposing the key.
type GeminiError struct {
	Status int
	Model  string
	Detail string
}

func (e *GeminiError) Error() string {
	return fmt.Sprintf("gemini %s (%d): %s", e.Model, e.Status, e.Detail)
}

// Unavailable reports a wrong or retired model name. That is worth trying on the
// next known model, but never worth sending twice to the same one.
func (e *GeminiError) Unavailable() bool {
	if e.Status == http.StatusNotFound {
		return true
	}
	if e.Status != http.StatusBadRequest {
		return false
	}
	detail := strings.ToLower(e.Detail)
	mentionsModel := strings.Contains(detail, "model")
	return mentionsModel && (strings.Contains(detail, "not found") ||
		strings.Contains(detail, "not supported") ||
		strings.Contains(detail, "unsupported") ||
		strings.Contains(detail, "does not exist"))
}

// requestTimeout stays below the limit of the proxy in front of the API (Vercel
// cuts a slow rewrite), so a slow model becomes a JSON error the form can
// explain instead of a dropped connection the browser cannot read.
const requestTimeout = 12 * time.Second

// modelCandidates is the configured model first, then a safety net for a retired,
// mistyped or overloaded GEMINI_MODEL. The second entry is a different model
// family on purpose: gemini-2.5-flash now routes to gemini-3.5-flash-lite, so
// using it here would retry the same backend that just failed.
func (s *Service) modelCandidates() []string {
	models := []string{strings.TrimSpace(s.Cfg.GeminiModel), "gemini-3.8-flash", "gemini-3.5-flash-lite"}
	seen := make(map[string]bool, len(models))
	out := make([]string, 0, len(models))
	for _, model := range models {
		if model == "" || seen[model] {
			continue
		}
		seen[model] = true
		out = append(out, model)
	}
	return out
}

// ParseListingDraft asks Gemini to read an advert into the Add-a-car fields.
func (s *Service) ParseListingDraft(ctx context.Context, text string) (*ListingDraft, error) {
	if s.Cfg.GeminiAPIKey == "" {
		return nil, ErrDisabled
	}
	text = strings.TrimSpace(text)
	// Reject junk here, before a single Gemini request is spent on it.
	if !looksLikeCarAdvert(text) {
		return nil, ErrNotAdvert
	}
	// Longer text only costs quota and rarely adds a usable field.
	if utf8.RuneCountInString(text) > 2000 {
		text = string([]rune(text)[:2000])
	}

	// Pasting the same advert twice must not spend quota twice.
	key := draftCacheKey(text)
	if draft, ok := cachedDraft(key); ok {
		return draft, nil
	}

	var lastErr error
	for _, model := range s.modelCandidates() {
		draft, err := s.generateDraft(ctx, model, text)
		if err == nil {
			storeDraft(key, draft)
			return draft, nil
		}
		lastErr = err
		var gerr *GeminiError
		if !errors.As(err, &gerr) || !gerr.Unavailable() {
			break
		}
		log.Printf("ai: model %s is unavailable, trying the next one: %v", model, err)
	}
	if errors.Is(lastErr, context.DeadlineExceeded) || errors.Is(lastErr, ErrTimeout) {
		return nil, ErrTimeout
	}
	return nil, lastErr
}

// generateDraft is one Gemini call. It never retries: a failed attempt returns
// the error so the handler can explain it instead of quietly spending again.
func (s *Service) generateDraft(ctx context.Context, model, text string) (*ListingDraft, error) {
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
			"maxOutputTokens":  600,
		},
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}

	ctx, cancel := context.WithTimeout(ctx, requestTimeout)
	defer cancel()
	url := fmt.Sprintf("https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent", model)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	// The key travels in a header, so it never appears in a URL or access log.
	req.Header.Set("x-goog-api-key", s.Cfg.GeminiAPIKey)

	client := &http.Client{Timeout: requestTimeout}
	res, err := client.Do(req)
	if err != nil {
		if errors.Is(err, context.DeadlineExceeded) {
			return nil, ErrTimeout
		}
		return nil, err
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	if res.StatusCode >= 300 {
		log.Printf("ai: gemini %s answered %s: %s", model, res.Status, truncateForLog(string(raw)))
		return nil, &GeminiError{Status: res.StatusCode, Model: model, Detail: googleDetail(raw)}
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
	clean := cleanDraftFor(draft, advertLanguage(text))
	// Nothing usable came back: treat the text as "not a car advert" instead of
	// nudging the admin to send it again and spend more quota.
	if clean.Make == "" && clean.Model == "" && clean.Year == 0 && clean.PriceRwf == 0 {
		return nil, ErrNotAdvert
	}
	return clean, nil
}

// googleDetail pulls Google's own message out of an error reply so the admin
// sees why the call failed (bad key, quota, wrong model) instead of "failed".
func googleDetail(raw []byte) string {
	var payload struct {
		Error struct {
			Message string `json:"message"`
			Status  string `json:"status"`
		} `json:"error"`
	}
	if err := json.Unmarshal(raw, &payload); err == nil && strings.TrimSpace(payload.Error.Message) != "" {
		return truncateRunes(strings.TrimSpace(payload.Error.Message), 180)
	}
	return "unexpected reply from Gemini"
}

func truncateRunes(text string, limit int) string {
	if utf8.RuneCountInString(text) <= limit {
		return text
	}
	return string([]rune(text)[:limit])
}

func truncateForLog(text string) string {
	return truncateRunes(strings.ReplaceAll(text, "\n", " "), 400)
}

// The draft cache keeps a repeated paste from costing a second Gemini request.
// It is small, short lived and in-process, which is all this needs: a spammer
// still hits the rate limit, and the cache only helps the honest repeat.
const (
	draftCacheTTL = 10 * time.Minute
	draftCacheMax = 200
)

type draftCacheEntry struct {
	draft ListingDraft
	at    time.Time
}

var draftCache = struct {
	sync.Mutex
	items map[string]draftCacheEntry
}{items: make(map[string]draftCacheEntry)}

func draftCacheKey(text string) string {
	normalised := strings.ToLower(strings.Join(strings.Fields(text), " "))
	hash := fnv.New64a()
	_, _ = hash.Write([]byte(normalised))
	return strconv.FormatUint(hash.Sum64(), 16)
}

func cachedDraft(key string) (*ListingDraft, bool) {
	draftCache.Lock()
	defer draftCache.Unlock()
	entry, ok := draftCache.items[key]
	if !ok || time.Since(entry.at) > draftCacheTTL {
		return nil, false
	}
	draft := entry.draft
	return &draft, true
}

func storeDraft(key string, draft *ListingDraft) {
	draftCache.Lock()
	defer draftCache.Unlock()
	if len(draftCache.items) >= draftCacheMax {
		for k, entry := range draftCache.items {
			if time.Since(entry.at) > draftCacheTTL {
				delete(draftCache.items, k)
			}
		}
		if len(draftCache.items) >= draftCacheMax {
			draftCache.items = make(map[string]draftCacheEntry)
		}
	}
	draftCache.items[key] = draftCacheEntry{draft: *draft, at: time.Now()}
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
// can never publish nonsense. It writes the English fallback description.
func cleanDraft(d ListingDraft) *ListingDraft {
	return cleanDraftFor(d, "en")
}

// cleanDraftFor is cleanDraft with the fallback description in the advert's
// language, so a Kinyarwanda advert never gets an English description.
func cleanDraftFor(d ListingDraft, lang string) *ListingDraft {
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
	// A Kinyarwanda advert must not carry an English comment. Only text that is
	// clearly English is dropped, so a Kinyarwanda description the detector does
	// not fully recognise survives instead of being replaced by the fallback.
	if lang == "rw" && out.Description != "" && looksEnglish(out.Description) {
		out.Description = ""
	}
	if out.Description == "" {
		out.Description = fallbackDescriptionFor(out, lang)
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

// fallbackDescriptionFor writes the short description in the advert's language,
// so a Kinyarwanda advert gets a Kinyarwanda comment rather than English.
func fallbackDescriptionFor(d *ListingDraft, lang string) string {
	location := d.Location
	if location == "" {
		location = "Kigali"
	}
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
	kinyarwanda := lang == "rw"
	if len(bits) == 0 {
		if kinyarwanda {
			return "Imodoka igurishwa i " + location + ". Hamagara itsinda kugira ubone ibisobanuro."
		}
		return "Car for sale in " + location + ". Contact the team for details."
	}
	if kinyarwanda {
		return strings.Join(bits, " · ") + ". Iraboneka i " + location + "."
	}
	return strings.Join(bits, " · ") + ". Available now in " + location + "."
}

// Language detection for auto-fill text.
//
// A handful of keywords decided this before, which meant a real Kinyarwanda
// sentence built from other words was thrown away while English made of ordinary
// car words slipped through. Both vocabularies below are much wider and the text
// is scored word by word, with a small bonus for Bantu noun-class prefixes so an
// unseen Kinyarwanda word still counts as evidence.
//
// The rule is one-sided on purpose: only text that is clearly more English than
// Kinyarwanda is replaced, so an uncertain description is kept rather than
// rewritten with fields the seller may already have described better.
var kinyarwandaWords = wordSet(
	// Function words and connectives.
	"ni", "na", "mu", "muri", "kuri", "ku", "i", "ya", "wa", "za", "bya",
	"cya", "rya", "ko", "ngo", "kandi", "ariko", "cyangwa", "nta", "yose",
	"byose", "ubu", "none", "uyu", "iyi", "iki", "aka", "uri", "iri", "uru",
	"kuva", "kugeza", "hamwe", "kugira", "kuko", "niba", "igihe", "ndetse",
	"yego", "oya",
	// Car and sale words.
	"imodoka", "modoka", "ikinyabiziga", "mutuka", "gari", "igurishwa",
	"kugurisha", "kugura", "ihari", "irahari", "ifite", "ufite", "ikoresha",
	"ukoresha", "amafaranga", "igiciro", "umwaka", "lisansi", "mazutu",
	"hamagara", "duhamagare", "baza", "saba", "kubona", "ibisobanuro", "ubone",
	"vuba", "mushya", "shya", "gishya", "nshya", "kera", "imbere", "inyuma",
	"hejuru", "iraboneka", "kuboneka", "kibazo", "sawa", "nziza", "cyane",
	"nkeyi", "nini", "ntoya", "inguzanyo", "ubwishingizi", "papye", "dokima",
	"umukiriya", "abantu", "gutanga", "kwishyura", "yishyuye",
)

// englishWords are English function words plus the car words a description is
// normally built from. Words both languages use ("brand", "model", "year") are in
// neither set, so they cannot tilt the result.
var englishWords = wordSet(
	"the", "a", "an", "and", "or", "with", "without", "for", "from", "in",
	"on", "at", "to", "of", "is", "are", "was", "were", "be", "this", "that",
	"these", "those", "it", "its", "has", "have", "had", "now", "new", "used",
	"available", "price", "call", "contact", "owner", "first", "second",
	"engine", "body", "automatic", "manual", "petrol", "diesel", "hybrid",
	"electric", "kilometers", "kilometres", "km", "clean", "condition",
	"well", "kept", "accident", "free", "original", "interior", "seats", "air",
	"conditioning", "sunroof", "leather", "alloy", "wheels", "tyres", "service",
	"history", "documents", "negotiable", "urgent", "sale", "selling", "buy",
	"car", "vehicle", "excellent", "good", "very", "low", "high", "mileage",
	"color", "colour", "black", "white", "silver", "grey", "blue", "red",
	"located", "location", "view", "test", "drive", "financing", "loan",
	"insurance", "imported", "local", "registered", "doors", "nice", "paint",
	"warranty", "trade", "swap", "cash", "mobile", "phone", "whatsapp", "my",
)

// bantuPrefixes are Kinyarwanda noun-class prefixes. A word a seller wrote that
// we do not know still looks like Kinyarwanda when it carries one.
var bantuPrefixes = []string{
	"aba", "umu", "iki", "ibi", "imi", "ama", "ubu", "aka", "igu", "igi",
	"iyi", "iri", "uru", "utu", "ish", "icy", "iby", "umw", "inz", "iny",
	"ind", "ing", "int", "imb", "ubw", "uku", "aha",
}

// kinyarwandaPrefixBonus caps how much morphology can contribute, so a couple of
// coincidental prefixes cannot outvote clear English words.
const kinyarwandaPrefixBonus = 2

func wordSet(words ...string) map[string]bool {
	set := make(map[string]bool, len(words))
	for _, word := range words {
		set[word] = true
	}
	return set
}

// textTokens lowercases the text and splits it on anything that is not a letter.
func textTokens(text string) []string {
	return strings.FieldsFunc(strings.ToLower(text), func(r rune) bool {
		return !unicode.IsLetter(r)
	})
}

// languageScores weighs how much of the text reads as Kinyarwanda and how much as
// English. Known words count double; a Bantu prefix adds a point, capped.
func languageScores(text string) (rw, en int) {
	bonus := 0
	for _, token := range textTokens(text) {
		switch {
		case kinyarwandaWords[token]:
			rw += 2
		case englishWords[token]:
			en += 2
		case bonus < kinyarwandaPrefixBonus && hasBantuPrefix(token):
			rw++
			bonus++
		}
	}
	return rw, en
}

func hasBantuPrefix(token string) bool {
	if len(token) < 5 {
		return false
	}
	for _, prefix := range bantuPrefixes {
		if strings.HasPrefix(token, prefix) {
			return true
		}
	}
	return false
}

// looksKinyarwanda reports positive evidence of Kinyarwanda, not merely the
// absence of English.
func looksKinyarwanda(text string) bool {
	rw, en := languageScores(text)
	return rw > 0 && rw >= en
}

// looksEnglish reports text that is clearly more English than Kinyarwanda. Text
// with no evidence either way is not English, so the caller keeps it.
func looksEnglish(text string) bool {
	rw, en := languageScores(text)
	return en > rw
}

// advertLanguage reports "rw" for a Kinyarwanda advert and "en" otherwise.
func advertLanguage(text string) string {
	if looksKinyarwanda(text) {
		return "rw"
	}
	return "en"
}

// advertKeywords are the words a car advert almost always contains, in the
// languages sellers use here. They are checked locally so junk never reaches
// Gemini.
var advertKeywords = []string{
	"toyota", "nissan", "suzuki", "volkswagen", "vw", "mitsubishi", "kia", "byd", "honda",
	"hyundai", "mazda", "mercedes", "bmw", "land rover", "range rover", "foton", "changan",
	"leapmotor", "ford", "peugeot", "renault", "isuzu", "subaru", "daihatsu", "lexus",
	"audi", "jeep", "chevrolet", "opel", "fiat", "volvo", "benz", "car", "auto", "vehicle",
	// Model names, because a WhatsApp forward often drops the brand: "Prado 2016 20M".
	"prado", "premio", "harrier", "fielder", "probox", "vitz", "axio", "rav4", "hilux",
	"corolla", "camry", "noah", "voxy", "passo", "raize", "aqua", "prius", "demio", "fit",
	"land cruiser", "landcruiser", "x-trail", "c200",
	"imodoka", "modoka", "ikinyabiziga", "mutuka", "gari", "voiture", "moteur", "mashini",
	"brand", "model", "year", "fuel", "price", "transmission", "mileage", "hybrid",
	"petrol", "diesel", "automatic", "manual", "km", "cc",
}

// looksLikeCarAdvert is a cheap local gate: some words, plus a car
// brand/keyword or a 4-digit year. It cannot be perfect, but it stops links,
// code, emoji-only messages and other junk from using the API. Short forwards
// like "Prado 2016 20M" are real adverts sellers paste, so the gate must not
// demand full sentences.
func looksLikeCarAdvert(text string) bool {
	runes := []rune(strings.TrimSpace(text))
	if len(runes) < 8 {
		return false
	}
	if len(runes) > 4000 {
		return true // let the caller trim a long, real advert
	}
	letters, digits := 0, 0
	for _, r := range runes {
		switch {
		case unicode.IsLetter(r):
			letters++
		case unicode.IsDigit(r):
			digits++
		}
	}
	// "TX 2018 12M" has two letters but is a legitimate advert; "2018" alone has
	// none and is not.
	if letters < 2 {
		return false
	}

	lower := strings.ToLower(text)
	// A bare URL is not an advert.
	if strings.Contains(lower, "http://") || strings.Contains(lower, "https://") {
		if letters < 40 {
			return false
		}
	}
	for _, keyword := range advertKeywords {
		if strings.Contains(lower, keyword) {
			return true
		}
	}
	// No brand or model we know, but a model year plus numbers is still an
	// advert ("TX 2018 12M"), while prose without any figure is not.
	return digits > 0 && hasYear(lower)
}

// hasYear reports whether the text contains a likely model year (19xx/20xx).
func hasYear(text string) bool {
	for i := 0; i+3 < len(text); i++ {
		if (text[i] == '1' && text[i+1] == '9') || (text[i] == '2' && text[i+1] == '0') {
			c := 0
			for j := i; j < i+4 && j < len(text); j++ {
				if text[j] >= '0' && text[j] <= '9' {
					c++
				}
			}
			if c == 4 {
				return true
			}
		}
	}
	return false
}
