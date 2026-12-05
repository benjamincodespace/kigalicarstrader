package services

// Golden-advert evaluation for the AI auto-fill.
//
// These tests call the real Gemini API, so they are skipped unless GEMINI_API_KEY
// is set (and skipped in -short runs). When the key is present they score the
// model field by field against adverts written the way sellers actually paste
// them: Kinyarwanda, French, English and terse WhatsApp forwards.
//
//	GEMINI_API_KEY=... go test ./internal/services -run TestGoldenAdverts -v
//
// A prompt or model change that lowers the score shows up as failing mismatches
// instead of a vague feeling that the form got worse. Every run spends quota.

import (
	"context"
	"os"
	"strconv"
	"strings"
	"testing"

	"github.com/kigalicarstrader/backend/internal/config"
)

// goldenAccuracy is the share of scored fields the model must get right. It is
// below 1 because a language model can phrase a model name differently; a drop
// past this line means a real regression.
const goldenAccuracy = 0.85

type goldenAdvert struct {
	name string
	text string
	// Empty expectations are not scored.
	make         string
	model        string
	year         int
	priceRwf     int64
	fuel         string
	transmission string
	condition    string
	// kinyarwanda marks an advert written in Kinyarwanda: the description it
	// produces must be Kinyarwanda too.
	kinyarwanda bool
}

var goldenAdverts = []goldenAdvert{
	{
		name:         "english full",
		text:         "Toyota RAV4 2019, 12.5M RWF, diesel, automatic, 45,000 km, Kigali",
		make:         "Toyota",
		model:        "RAV4",
		year:         2019,
		priceRwf:     12_500_000,
		fuel:         "Diesel",
		transmission: "Automatic",
	},
	{
		name:        "kinyarwanda",
		text:        "Imodoka Toyota Premio 2017 ihari, 9.8M, ikoresha lisansi, i Kigali",
		make:        "Toyota",
		model:       "Premio",
		year:        2017,
		priceRwf:    9_800_000,
		kinyarwanda: true,
	},
	{
		name:         "french",
		text:         "Nissan X-Trail 2018, boîte automatique, 15 000 000 RWF, Kigali",
		make:         "Nissan",
		model:        "X-Trail",
		year:         2018,
		priceRwf:     15_000_000,
		transmission: "Automatic",
	},
	{
		name:         "terse forward",
		text:         "Prado 2016 22M automatic",
		model:        "Prado",
		year:         2016,
		priceRwf:     22_000_000,
		transmission: "Automatic",
	},
	{
		name:         "small hatchback",
		text:         "Suzuki Alto 2020, 5.5M, petrol, manual, 60,000 km",
		make:         "Suzuki",
		model:        "Alto",
		year:         2020,
		priceRwf:     5_500_000,
		fuel:         "Petrol",
		transmission: "Manual",
	},
	{
		name:      "brand new electric",
		text:      "Brand new BYD Atto 3 2024, 35M, electric",
		make:      "BYD",
		model:     "Atto 3",
		year:      2024,
		priceRwf:  35_000_000,
		fuel:      "Electric",
		condition: "new",
	},
	{
		name:     "diesel suv",
		text:     "Toyota Harrier 2015, 18M, Kigali, diesel",
		make:     "Toyota",
		model:    "Harrier",
		year:     2015,
		priceRwf: 18_000_000,
		fuel:     "Diesel",
	},
	{
		name:     "german sedan",
		text:     "Mercedes Benz C200 2014, 14.5M",
		make:     "Mercedes",
		model:    "C200",
		year:     2014,
		priceRwf: 14_500_000,
	},
	{
		name:         "hybrid van",
		text:         "Toyota Noah 2019, 9.5M, hybrid, automatic",
		make:         "Toyota",
		model:        "Noah",
		year:         2019,
		priceRwf:     9_500_000,
		fuel:         "Hybrid",
		transmission: "Automatic",
	},
	{
		name:         "cheap manual",
		text:         "Honda Fit 2013, 6M, petrol, manual, 130,000 km",
		make:         "Honda",
		model:        "Fit",
		year:         2013,
		priceRwf:     6_000_000,
		fuel:         "Petrol",
		transmission: "Manual",
	},
	{
		name:     "price with decimal",
		text:     "Mazda Demio 2018, 7.2M, 85 000 km",
		make:     "Mazda",
		model:    "Demio",
		year:     2018,
		priceRwf: 7_200_000,
	},
	{
		name:     "land cruiser",
		text:     "Land Cruiser 2015, 45M diesel",
		model:    "Land Cruiser",
		year:     2015,
		priceRwf: 45_000_000,
		fuel:     "Diesel",
	},
}

func TestGoldenAdvertsAgainstGemini(t *testing.T) {
	key := strings.TrimSpace(os.Getenv("GEMINI_API_KEY"))
	if key == "" {
		t.Skip("set GEMINI_API_KEY to score the model against the golden adverts")
	}
	if testing.Short() {
		t.Skip("the golden adverts call the live model")
	}
	model := strings.TrimSpace(os.Getenv("GEMINI_MODEL"))
	if model == "" {
		model = "gemini-3.5-flash-lite"
	}
	svc := &Service{Cfg: &config.Config{GeminiAPIKey: key, GeminiModel: model}}

	matchedTotal, scoredTotal := 0, 0
	for _, advert := range goldenAdverts {
		draft, err := svc.ParseListingDraft(context.Background(), advert.text)
		if err != nil {
			t.Errorf("%s: %v", advert.name, err)
			continue
		}
		matched, scored, misses := scoreGoldenDraft(advert, *draft)
		matchedTotal += matched
		scoredTotal += scored
		if len(misses) == 0 {
			t.Logf("%-22s %d/%d", advert.name, matched, scored)
			continue
		}
		t.Logf("%-22s %d/%d  wrong: %s", advert.name, matched, scored, strings.Join(misses, ", "))
	}

	if scoredTotal == 0 {
		t.Fatal("no golden advert was scored")
	}
	accuracy := float64(matchedTotal) / float64(scoredTotal)
	t.Logf("model %s: %d/%d fields matched (%.0f%%), pass mark %.0f%%",
		model, matchedTotal, scoredTotal, accuracy*100, goldenAccuracy*100)
	if accuracy < goldenAccuracy {
		t.Fatalf("golden advert accuracy %.0f%% is below the %.0f%% pass mark",
			accuracy*100, goldenAccuracy*100)
	}
}

// scoreGoldenDraft compares the fields the advert states. Fields left empty in
// the golden row are not scored, so a test only fails on what the text says.
func scoreGoldenDraft(golden goldenAdvert, draft ListingDraft) (matched, scored int, misses []string) {
	text := func(label, want, got string) {
		if want == "" {
			return
		}
		scored++
		if sameVehicleText(got, want) {
			matched++
			return
		}
		misses = append(misses, label+"="+quote(got)+" want "+quote(want))
	}
	number := func(label string, want, got int64) {
		if want == 0 {
			return
		}
		scored++
		if got == want {
			matched++
			return
		}
		misses = append(misses, label+"="+strconv.FormatInt(got, 10)+" want "+strconv.FormatInt(want, 10))
	}

	text("make", golden.make, draft.Make)
	text("model", golden.model, draft.Model)
	text("fuel", golden.fuel, draft.Fuel)
	text("transmission", golden.transmission, draft.Transmission)
	text("condition", golden.condition, draft.Condition)
	number("year", int64(golden.year), int64(draft.Year))
	number("priceRwf", golden.priceRwf, draft.PriceRwf)

	// The form shows the description, so an empty one looks like the AI did
	// nothing, whatever the advert said.
	scored++
	if strings.TrimSpace(draft.Description) != "" {
		matched++
	} else {
		misses = append(misses, "description empty")
	}
	// A Kinyarwanda advert must not come back with an English comment.
	if golden.kinyarwanda {
		scored++
		if containsKinyarwanda(draft.Description) {
			matched++
		} else {
			misses = append(misses, "description not in Kinyarwanda: "+quote(draft.Description))
		}
	}
	return matched, scored, misses
}

// sameVehicleText ignores case, spacing and punctuation so "Mercedes-Benz"
// matches "Mercedes Benz" and "X Trail" matches "X-Trail".
func sameVehicleText(got, want string) bool {
	g, w := normaliseVehicleText(got), normaliseVehicleText(want)
	if g == "" || w == "" {
		return false
	}
	return g == w || strings.Contains(g, w) || strings.Contains(w, g)
}

func normaliseVehicleText(value string) string {
	value = strings.ToLower(strings.TrimSpace(value))
	return strings.NewReplacer(" ", "", "-", "", ".", "", ",", "").Replace(value)
}

func quote(value string) string { return `"` + value + `"` }

// The golden adverts themselves must pass the local gate, or the eval would
// silently score fewer cases than it lists.
func TestGoldenAdvertsPassTheLocalGate(t *testing.T) {
	for _, advert := range goldenAdverts {
		if !looksLikeCarAdvert(advert.text) {
			t.Errorf("%s would be refused before Gemini sees it: %q", advert.name, advert.text)
		}
	}
}

// The scorer is tested without the model, so a broken scorer cannot make the
// live eval look better or worse than it is.
func TestScoreGoldenDraft(t *testing.T) {
	golden := goldenAdvert{
		name: "scorer", text: "x",
		make: "Toyota", model: "RAV4", year: 2019, priceRwf: 12_500_000,
		fuel: "Diesel", transmission: "Automatic",
	}

	perfect := ListingDraft{Make: "Toyota", Model: "RAV4", Year: 2019, PriceRwf: 12_500_000, Fuel: "Diesel", Transmission: "Automatic", Description: "2019 Toyota RAV4, diesel."}
	matched, scored, misses := scoreGoldenDraft(golden, perfect)
	if matched != 7 || scored != 7 || len(misses) != 0 {
		t.Fatalf("perfect draft scored %d/%d %v, want 7/7", matched, scored, misses)
	}

	// A different spelling of the same model still counts, and so does a brand
	// written with its suffix.
	close := ListingDraft{Make: "Toyota Motor", Model: "rav4 ", Year: 2019, PriceRwf: 12_500_000, Fuel: "diesel", Transmission: "automatic", Description: "Toyota RAV4"}
	if matched, scored, misses := scoreGoldenDraft(golden, close); matched != 7 || scored != 7 {
		t.Fatalf("close draft scored %d/%d %v, want 7/7", matched, scored, misses)
	}

	wrong := ListingDraft{Make: "Nissan", Model: "X-Trail", Year: 2018, PriceRwf: 15_000_000, Fuel: "Petrol", Transmission: "Manual"}
	matched, scored, misses = scoreGoldenDraft(golden, wrong)
	if matched != 0 || scored != 7 {
		t.Fatalf("wrong draft scored %d/%d, want 0/7", matched, scored)
	}
	if len(misses) != 7 {
		t.Fatalf("wrong draft reported %d misses, want 7: %v", len(misses), misses)
	}

	// Fields the advert does not state are not scored, but a description is
	// always scored.
	partial := goldenAdvert{name: "partial", text: "x", make: "Toyota"}
	if _, scored, _ := scoreGoldenDraft(partial, ListingDraft{Make: "Toyota", Description: "Toyota"}); scored != 2 {
		t.Fatalf("scored %d fields for a row that states one, want 2 (make + description)", scored)
	}

	// A Kinyarwanda row must come back with a Kinyarwanda description.
	rw := goldenAdvert{name: "rw", text: "x", kinyarwanda: true}
	if matched, scored, _ := scoreGoldenDraft(rw, ListingDraft{Description: "Toyota Premio. Iraboneka i Kigali."}); matched != 2 || scored != 2 {
		t.Fatalf("kinyarwanda draft scored %d/%d, want 2/2", matched, scored)
	}
	if matched, scored, misses := scoreGoldenDraft(rw, ListingDraft{Description: "Available now in Kigali."}); matched != 1 || scored != 2 {
		t.Fatalf("english description scored %d/%d, want 1/2: %v", matched, scored, misses)
	}
}
