package utils

import (
	"crypto/rand"
	"encoding/hex"
	"regexp"
	"strconv"
	"strings"

	"go.mongodb.org/mongo-driver/bson/primitive"
)

var rwandaPhone = regexp.MustCompile(`^(?:250|0)?(7[2389]\d{7})$`)

// NormalizePhone converts Rwandan numbers to +2507XXXXXXXX, or returns "" when
// the number is not valid. The phone number is the account identifier.
func NormalizePhone(input string) string {
	d := strings.NewReplacer(" ", "", "-", "", "(", "", ")", "").Replace(strings.TrimSpace(input))
	d = strings.TrimPrefix(d, "+")
	m := rwandaPhone.FindStringSubmatch(d)
	if m == nil {
		return ""
	}
	return "+250" + m[1]
}

// ObjectID parses a 24-character hex id.
func ObjectID(hexID string) (primitive.ObjectID, bool) {
	id, err := primitive.ObjectIDFromHex(strings.TrimSpace(hexID))
	if err != nil {
		return primitive.NilObjectID, false
	}
	return id, true
}

// Pagination clamps user supplied page values.
func Pagination(pageRaw, sizeRaw string, defaultSize, maxSize int) (int, int) {
	page, _ := strconv.Atoi(pageRaw)
	if page < 1 {
		page = 1
	}
	size, _ := strconv.Atoi(sizeRaw)
	if size < 1 {
		size = defaultSize
	}
	if size > maxSize {
		size = maxSize
	}
	return page, size
}

// Skip returns the offset for a 1-indexed page.
func Skip(page, pageSize int) int64 {
	return int64((page - 1) * pageSize)
}

// RandomToken returns a 32-byte hex token for password resets and tickets.
func RandomToken() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}
