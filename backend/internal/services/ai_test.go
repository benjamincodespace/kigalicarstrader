package services

import (
	"context"
	"strings"
	"testing"

	"github.com/kigalicarstrader/backend/internal/config"
)

func TestCleanDraftKeepsOnlyValidValues(t *testing.T) {
	got := cleanDraft(ListingDraft{
		Make:         " Toyota ",
		Model:        "Prius",
		Year:         2011,
		Condition:    "USED",
		Fuel:         "hybrid",
		Transmission: "automatic",
		MileageKm:    -5,
		PriceRwf:     10_500_000,
		Location:     "",
	})

	if got.Make != "Toyota" || got.Model != "Prius" {
		t.Fatalf("make/model not cleaned: %+v", got)
	}
	if got.Fuel != "Hybrid" || got.Transmission != "Automatic" {
		t.Fatalf("fuel/transmission not canonical: %+v", got)
	}
	if got.Condition != "used" {
		t.Fatalf("condition = %q, want used", got.Condition)
	}
	if got.MileageKm != 0 {
		t.Fatalf("negative mileage should reset, got %d", got.MileageKm)
	}
	if got.Location != "Kigali" {
		t.Fatalf("location = %q, want Kigali", got.Location)
	}
	if got.Description == "" {
		t.Fatal("a short description must be generated when the advert has none")
	}
}

func TestCleanDraftDropsUnknownFields(t *testing.T) {
	got := cleanDraft(ListingDraft{
		Make:         "Toyota",
		Model:        "RAV4",
		Year:         1900,
		Condition:    "something",
		Fuel:         "Steam",
		Transmission: "CVT-ish",
		PriceRwf:     -1,
	})

	if got.Year != 0 {
		t.Fatalf("out-of-range year should clear, got %d", got.Year)
	}
	if got.Condition != "used" {
		t.Fatalf("unknown condition should default to used, got %q", got.Condition)
	}
	if got.Fuel != "" || got.Transmission != "" {
		t.Fatalf("unknown fuel/transmission should be empty, got %+v", got)
	}
	if got.PriceRwf != 0 {
		t.Fatalf("negative price should clear, got %d", got.PriceRwf)
	}
}

func TestLooksLikeCarAdvert(t *testing.T) {
	accept := []string{
		"❌❌❌  Prius shya !!!❌❌❌\nBrand : Toyota Prius\nYear : 2011\nFuel : Hybrid\nTransmission : Automatic\nPrice: 10,5M",
		"Imodoka nziza cyane igurishwa vuba, ariko ni ngombwa kugura",
		"Prado 2011 muri Kigali igurishwa",
		// Short WhatsApp forwards, the way sellers actually paste a car.
		"Prado 2016 20M",
		"TX 2018 12M",
		"Toyota 5M",
		"Premio 2017 9.8M automatic",
		"Imodoka 2019 15M",
	}
	for _, text := range accept {
		if !looksLikeCarAdvert(text) {
			t.Fatalf("rejected a real advert: %q", text)
		}
	}

	reject := []string{
		"hello",
		"2018",
		"12 000 000",
		"ab 1234",
		"https://example.com/some/link",
		"1234 5678 9012 3456",
		"🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥",
		"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa https://example.com",
	}
	for _, text := range reject {
		if looksLikeCarAdvert(text) {
			t.Fatalf("accepted junk: %q", text)
		}
	}
}

// Junk is refused before any Gemini call, so the configured key is never used.
func TestParseListingDraftRejectsJunkWithoutCallingGemini(t *testing.T) {
	svc := &Service{Cfg: &config.Config{GeminiAPIKey: "unused-key", GeminiModel: "gemini-2.5-flash"}}
	if _, err := svc.ParseListingDraft(context.Background(), "hello there friend, how are you today"); err != ErrNotAdvert {
		t.Fatalf("err = %v, want ErrNotAdvert", err)
	}
}

func TestParseListingDraftDisabledWithoutKey(t *testing.T) {
	svc := &Service{Cfg: &config.Config{}}
	if _, err := svc.ParseListingDraft(context.Background(), "Toyota RAV4 2020 price 20M"); err != ErrDisabled {
		t.Fatalf("err = %v, want ErrDisabled", err)
	}
}

func TestDraftCacheReturnsStoredDraft(t *testing.T) {
	key := draftCacheKey("Toyota RAV4 2020   Price 20M")
	if _, ok := cachedDraft(key); ok {
		t.Fatal("cache should start empty for this key")
	}
	storeDraft(key, &ListingDraft{Make: "Toyota", Model: "RAV4", Year: 2020})
	got, ok := cachedDraft(key)
	if !ok || got.Make != "Toyota" || got.Year != 2020 {
		t.Fatalf("cached draft = %+v, ok = %v", got, ok)
	}
	// Whitespace and case do not matter: the same advert is the same key.
	if draftCacheKey("toyota rav4 2020 price 20m") != key {
		t.Fatal("normalised text should share a cache key")
	}
}

func TestModelCandidatesSkipsDuplicateConfiguredModel(t *testing.T) {
	svc := &Service{Cfg: &config.Config{GeminiModel: "gemini-3.5-flash-lite"}}
	models := svc.modelCandidates()
	if len(models) != 2 || models[0] != "gemini-3.5-flash-lite" || models[1] != "gemini-3.8-flash" {
		t.Fatalf("models = %v", models)
	}
}

func TestModelCandidatesUseADifferentFallbackFamily(t *testing.T) {
	// gemini-2.5-flash now routes to gemini-3.5-flash-lite, so a fallback that
	// names it would retry the backend that just failed.
	svc := &Service{Cfg: &config.Config{GeminiModel: "gemini-3.5-flash-lite"}}
	models := svc.modelCandidates()
	if len(models) < 2 {
		t.Fatalf("models = %v, want the default plus a fallback", models)
	}
	for _, model := range models {
		if model == "gemini-2.5-flash" {
			t.Fatalf("models = %v, a routed model is not a fallback", models)
		}
	}
	if models[0] != "gemini-3.5-flash-lite" || models[1] == models[0] {
		t.Fatalf("models = %v, want flash-lite first and a different model second", models)
	}
}

func TestFallbackDescriptionUsesDetectedLocation(t *testing.T) {
	got := cleanDraft(ListingDraft{Make: "Toyota", Model: "RAV4", Year: 2019, Location: "Huye"})
	if !strings.Contains(got.Description, "Huye") {
		t.Fatalf("description = %q, want the detected location", got.Description)
	}
	if strings.Contains(got.Description, "Kigali") {
		t.Fatalf("description = %q, still claims Kigali", got.Description)
	}

	// A missing location still falls back to Kigali, which the form defaults to.
	blank := cleanDraft(ListingDraft{Make: "Toyota", Model: "RAV4", Year: 2019})
	if !strings.Contains(blank.Description, "Kigali") {
		t.Fatalf("description = %q, want the Kigali default", blank.Description)
	}
}

func TestGeminiErrorUnavailable(t *testing.T) {
	cases := []struct {
		err  *GeminiError
		want bool
	}{
		{&GeminiError{Status: 404, Detail: "model not found"}, true},
		{&GeminiError{Status: 400, Detail: "The model models/gemini-x is not found for API version v1beta"}, true},
		{&GeminiError{Status: 400, Detail: "API key not valid. Please pass a valid API key."}, false},
		{&GeminiError{Status: 429, Detail: "quota exceeded"}, false},
		{&GeminiError{Status: 500, Detail: "internal"}, false},
	}
	for _, tc := range cases {
		if got := tc.err.Unavailable(); got != tc.want {
			t.Fatalf("%+v Unavailable() = %v, want %v", tc.err, got, tc.want)
		}
	}
}

func TestGoogleDetail(t *testing.T) {
	raw := []byte(`{"error":{"code":400,"message":"API key not valid. Please pass a valid API key.","status":"INVALID_ARGUMENT"}}`)
	if got := googleDetail(raw); got != "API key not valid. Please pass a valid API key." {
		t.Fatalf("detail = %q", got)
	}
	if got := googleDetail([]byte("<html>bad gateway</html>")); got == "" {
		t.Fatal("expected a generic detail for a non-JSON reply")
	}
}

func TestAdvertLanguage(t *testing.T) {
	kinyarwanda := []string{
		"Imodoka Toyota Premio 2017 ihari, 9.8M, i Kigali",
		"Prado 2016 igurishwa vuba, hamagara",
		"Modoka nziza cyane, ifite amafaranga make",
	}
	for _, text := range kinyarwanda {
		if got := advertLanguage(text); got != "rw" {
			t.Errorf("advertLanguage(%q) = %q, want rw", text, got)
		}
	}
	others := []string{
		"Toyota RAV4 2019, 12.5M RWF, diesel, automatic",
		"Nissan X-Trail 2018, boîte automatique, 15 000 000 RWF",
		"Prado 2016 20M",
	}
	for _, text := range others {
		if got := advertLanguage(text); got != "en" {
			t.Errorf("advertLanguage(%q) = %q, want en", text, got)
		}
	}
}

func TestKinyarwandaFallbackDescription(t *testing.T) {
	got := cleanDraftFor(ListingDraft{Make: "Toyota", Model: "Premio", Year: 2017, Location: "Huye"}, "rw")
	if got.Description == "" {
		t.Fatal("a Kinyarwanda advert got no description")
	}
	if !strings.Contains(got.Description, "Iraboneka i Huye") {
		t.Fatalf("description = %q, want a Kinyarwanda sentence with the location", got.Description)
	}
	if strings.Contains(got.Description, "Available now") {
		t.Fatalf("description = %q, still in English", got.Description)
	}

	// With no usable fields at all the comment is still Kinyarwanda.
	bare := cleanDraftFor(ListingDraft{Location: "Kigali"}, "rw")
	if !strings.Contains(bare.Description, "Imodoka igurishwa i Kigali") {
		t.Fatalf("bare description = %q, want the Kinyarwanda fallback", bare.Description)
	}

	// An English advert is unchanged.
	english := cleanDraftFor(ListingDraft{Make: "Toyota", Model: "RAV4", Year: 2019, Location: "Huye"}, "en")
	if !strings.Contains(english.Description, "Available now in Huye") {
		t.Fatalf("english description = %q", english.Description)
	}
}

func TestKinyarwandaAdvertRejectsEnglishDescription(t *testing.T) {
	// The model ignored the language rule and answered in English.
	english := cleanDraftFor(ListingDraft{
		Make: "Toyota", Model: "Premio", Year: 2017, Location: "Kigali",
		Description: "A well kept 2017 Toyota Premio, petrol, automatic. Available now in Kigali.",
	}, "rw")
	if strings.Contains(english.Description, "Available now") || strings.Contains(english.Description, "well kept") {
		t.Fatalf("description = %q, the English text survived", english.Description)
	}
	if !strings.Contains(english.Description, "Iraboneka i Kigali") {
		t.Fatalf("description = %q, want the Kinyarwanda fallback", english.Description)
	}

	// A Kinyarwanda description from the model is kept as it is.
	kept := cleanDraftFor(ListingDraft{
		Make: "Toyota", Model: "Premio", Year: 2017, Location: "Kigali",
		Description: "Iyi modoka ni nziza cyane, ifite lisansi nkeyi.",
	}, "rw")
	if !strings.Contains(kept.Description, "Iyi modoka") {
		t.Fatalf("description = %q, a Kinyarwanda description was replaced", kept.Description)
	}

	// English adverts are untouched by the rule.
	en := cleanDraftFor(ListingDraft{
		Make: "Toyota", Model: "Premio", Year: 2017, Location: "Kigali",
		Description: "A well kept 2017 Toyota Premio.",
	}, "en")
	if en.Description != "A well kept 2017 Toyota Premio." {
		t.Fatalf("english description = %q, want it kept", en.Description)
	}
}

func TestKinyarwandaDescriptionSurvivesUnknownWords(t *testing.T) {
	// None of these sentences use a word from the old marker list.
	cases := []string{
		"Yose ni sawa, nta kibazo, uzayibona i Remera.",
		"Abantu bose bazi ko iyi modoka ari nziza.",
		"Uyu mukiriya yishyuye byose, igiciro ntikigenda.",
	}
	for _, description := range cases {
		got := cleanDraftFor(ListingDraft{Make: "Toyota", Model: "Premio", Year: 2017, Description: description}, "rw")
		if got.Description != description {
			t.Errorf("description %q was replaced with %q", description, got.Description)
		}
	}
}

func TestEnglishDescriptionIsStillReplaced(t *testing.T) {
	cases := []string{
		// No "available", no "the": nothing from the old marker list either.
		"Clean Toyota Premio, low mileage, first owner, call 0788123456.",
		"Nice car, good condition, new tyres, negotiable price.",
		"I am selling my RAV4, service history, leather seats.",
	}
	for _, description := range cases {
		got := cleanDraftFor(ListingDraft{Make: "Toyota", Model: "Premio", Year: 2017, Location: "Kigali", Description: description}, "rw")
		if got.Description == description {
			t.Errorf("english description %q was kept", description)
		}
		if strings.Contains(got.Description, "Toyota Premio") && !strings.Contains(got.Description, "Iraboneka") {
			t.Errorf("description = %q, want the Kinyarwanda fallback", got.Description)
		}
	}
}

func TestMixedDescriptionIsKept(t *testing.T) {
	// Kinyarwanda sentences about cars are full of English car words. A tie is not
	// evidence of English, so the model's text survives.
	description := "Toyota RAV4 2019, diesel, automatic, iraboneka i Kigali."
	if got := cleanDraftFor(ListingDraft{Description: description}, "rw"); got.Description != description {
		t.Fatalf("description = %q, want it kept", got.Description)
	}

	// With no language evidence at all, keep what the model wrote.
	bare := "Toyota Premio 2017"
	if got := cleanDraftFor(ListingDraft{Description: bare}, "rw"); got.Description != bare {
		t.Fatalf("description = %q, want it kept", got.Description)
	}
}

func TestLanguageScores(t *testing.T) {
	rw, en := languageScores("Imodoka nziza cyane, iraboneka i Kigali")
	if rw <= en || rw < 6 {
		t.Fatalf("kinyarwanda scored rw=%d en=%d", rw, en)
	}
	rw, en = languageScores("A clean car with low mileage, available now")
	if en <= rw || rw != 0 {
		t.Fatalf("english scored rw=%d en=%d", rw, en)
	}
	// Digits, brands and model codes carry no language signal.
	if rw, en := languageScores("Toyota RAV4 2019 45,000 km"); rw > 0 {
		t.Fatalf("neutral text scored rw=%d en=%d", rw, en)
	}
}
