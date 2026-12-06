package database

import (
	"strings"
	"testing"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"

	"github.com/kigalicarstrader/backend/internal/models"
)

// document marshals a value the way the driver sends it, so a test checks the
// BSON types the schema really sees (Go int → int32, int64 → long, and so on).
func document(t *testing.T, value interface{}) bson.M {
	t.Helper()
	raw, err := bson.Marshal(value)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	var doc bson.M
	if err := bson.Unmarshal(raw, &doc); err != nil {
		t.Fatalf("unmarshal: %v", err)
	}
	return doc
}

func vehicleSchema(t *testing.T) bson.M {
	t.Helper()
	validator, ok := collectionValidators()["vehicles"]
	if !ok {
		t.Fatal("no vehicles validator is installed")
	}
	schema, ok := validator["$jsonSchema"].(bson.M)
	if !ok {
		t.Fatal("the vehicles validator has no $jsonSchema")
	}
	return schema
}

// photoOnlyVehicle is the document the API writes when the administrator
// publishes a car from photos alone: no brand, no model, no year, no price.
func photoOnlyVehicle() *models.Vehicle {
	now := time.Now().UTC()
	return &models.Vehicle{
		SellerID:  primitive.NewObjectID(),
		Condition: "used",
		Status:    models.StatusActive,
		Images:    []models.Image{{URL: "/api/v1/media/vehicles/u/1.jpg", PublicID: "vehicles/u/1.jpg"}},
		CreatedAt: now,
		UpdatedAt: now,
	}
}

// The API accepts a listing with nothing but photos, so the collection schema
// must accept the document it writes. It did not, and the save failed with a
// bare 500 that looked like an upload problem.
func TestVehiclesSchemaAcceptsPhotoOnlyListing(t *testing.T) {
	if problem := schemaProblem(vehicleSchema(t), document(t, photoOnlyVehicle())); problem != "" {
		t.Fatalf("a photo-only listing is rejected by the vehicles schema: %s", problem)
	}
}

// A fully filled listing has to stay valid as well.
func TestVehiclesSchemaAcceptsCompleteListing(t *testing.T) {
	complete := photoOnlyVehicle()
	complete.Make = "Toyota"
	complete.Model = "RAV4"
	complete.Year = 2024
	complete.PriceRwf = 40_000_000
	complete.Condition = "new"
	if problem := schemaProblem(vehicleSchema(t), document(t, complete)); problem != "" {
		t.Fatalf("a complete listing is rejected by the vehicles schema: %s", problem)
	}
}

// Loosening the schema for photo-only listings must not stop it from catching
// values the API itself refuses.
func TestVehiclesSchemaStillRejectsBadValues(t *testing.T) {
	cases := []struct {
		name string
		edit func(*models.Vehicle)
	}{
		{"year before cars existed", func(v *models.Vehicle) { v.Year = 1800 }},
		{"year after the limit", func(v *models.Vehicle) { v.Year = 2101 }},
		{"negative price", func(v *models.Vehicle) { v.PriceRwf = -1 }},
		{"brand longer than the limit", func(v *models.Vehicle) { v.Make = strings.Repeat("a", 61) }},
		{"model longer than the limit", func(v *models.Vehicle) { v.Model = strings.Repeat("b", 61) }},
		{"unknown condition", func(v *models.Vehicle) { v.Condition = "broken" }},
		{"unknown status", func(v *models.Vehicle) { v.Status = "nonsense" }},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			v := photoOnlyVehicle()
			tc.edit(v)
			if problem := schemaProblem(vehicleSchema(t), document(t, v)); problem == "" {
				t.Fatalf("%s should be rejected", tc.name)
			}
		})
	}

	withoutCondition := document(t, photoOnlyVehicle())
	delete(withoutCondition, "condition")
	if schemaProblem(vehicleSchema(t), withoutCondition) == "" {
		t.Fatal("a listing without a condition should be rejected")
	}
}

// schemaProblem reports the first way doc breaks the validator, or "" when it
// fits. It understands the subset of $jsonSchema this project uses, so the test
// runs without a database.
func schemaProblem(schema bson.M, doc bson.M) string {
	if required, ok := schema["required"].([]string); ok {
		for _, key := range required {
			if _, present := doc[key]; !present {
				return "missing required field " + key
			}
		}
	}
	properties, ok := schema["properties"].(bson.M)
	if !ok {
		return ""
	}
	for key, raw := range properties {
		rule, ok := raw.(bson.M)
		if !ok {
			continue
		}
		value, present := doc[key]
		if !present {
			continue
		}
		if problem := ruleProblem(rule, value); problem != "" {
			return key + ": " + problem
		}
	}
	return ""
}

func ruleProblem(rule bson.M, value interface{}) string {
	// A field may offer several accepted shapes (the year is either 0 or inside
	// the real range); it is fine when any one of them matches.
	if options, ok := rule["anyOf"].([]bson.M); ok {
		for _, option := range options {
			if ruleProblem(option, value) == "" {
				return ""
			}
		}
		return "matches none of the allowed shapes"
	}
	if want, ok := rule["bsonType"].(string); ok {
		switch want {
		case "string":
			text, ok := value.(string)
			if !ok {
				return "not a string"
			}
			length := len([]rune(text))
			if least, ok := asNumber(rule["minLength"]); ok && length < int(least) {
				return "shorter than minLength"
			}
			if most, ok := asNumber(rule["maxLength"]); ok && length > int(most) {
				return "longer than maxLength"
			}
		case "int", "long":
			number, ok := asNumber(value)
			if !ok {
				return "not a number"
			}
			if want == "int" {
				if _, isInt32 := value.(int32); !isInt32 {
					return "not stored as a 32-bit int"
				}
			} else if _, isInt64 := value.(int64); !isInt64 {
				return "not stored as a 64-bit long"
			}
			if least, ok := asNumber(rule["minimum"]); ok && number < least {
				return "below minimum"
			}
			if most, ok := asNumber(rule["maximum"]); ok && number > most {
				return "above maximum"
			}
		case "object":
			if _, isDoc := value.(bson.M); !isDoc {
				if _, isOrdered := value.(bson.D); !isOrdered {
					return "not an object"
				}
			}
		}
	}
	if allowed, ok := rule["enum"].([]string); ok {
		text, _ := value.(string)
		matches := false
		for _, option := range allowed {
			if option == text {
				matches = true
				break
			}
		}
		if !matches {
			return "not one of " + strings.Join(allowed, ", ")
		}
	}
	return ""
}

func asNumber(value interface{}) (float64, bool) {
	switch n := value.(type) {
	case int:
		return float64(n), true
	case int32:
		return float64(n), true
	case int64:
		return float64(n), true
	case float64:
		return n, true
	}
	return 0, false
}
