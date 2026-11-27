package utils

import (
	"strings"
	"testing"
	"time"
)

func TestNormalizePhone(t *testing.T) {
	cases := map[string]string{
		"0788123456":      "+250788123456",
		"+250788123456":   "+250788123456",
		"250 788 123 456": "+250788123456",
		"0788-123-456":    "+250788123456",
		"12345":           "",
	}
	for in, want := range cases {
		if got := NormalizePhone(in); got != want {
			t.Errorf("NormalizePhone(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestSignAndParseToken(t *testing.T) {
	secret := strings.Repeat("s", 40)
	token, err := SignToken(secret, "64f1a2b3c4d5e6f7a8b9c001", "user", ScopeSession, time.Hour)
	if err != nil {
		t.Fatalf("sign: %v", err)
	}
	claims, err := ParseToken(secret, token)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if claims.UserID != "64f1a2b3c4d5e6f7a8b9c001" || claims.Scope != ScopeSession {
		t.Fatalf("unexpected claims: %+v", claims)
	}
	if _, err := ParseToken(strings.Repeat("x", 40), token); err == nil {
		t.Fatal("expected invalid signature error")
	}
}

func TestExpiredTokenRejected(t *testing.T) {
	secret := strings.Repeat("s", 40)
	token, err := SignToken(secret, "64f1a2b3c4d5e6f7a8b9c001", "user", ScopeWS, -time.Minute)
	if err != nil {
		t.Fatalf("sign: %v", err)
	}
	if _, err := ParseToken(secret, token); err == nil {
		t.Fatal("expected expired token to be rejected")
	}
}

func TestPasswordHashing(t *testing.T) {
	hash, err := HashPassword("Password123!")
	if err != nil {
		t.Fatalf("hash: %v", err)
	}
	if hash == "Password123!" {
		t.Fatal("password was not hashed")
	}
	if !CheckPassword(hash, "Password123!") {
		t.Fatal("correct password rejected")
	}
	if CheckPassword(hash, "wrong-password") {
		t.Fatal("wrong password accepted")
	}
}

func TestPaginationClamped(t *testing.T) {
	page, size := Pagination("0", "999", 12, 48)
	if page != 1 || size != 48 {
		t.Fatalf("Pagination = (%d, %d), want (1, 48)", page, size)
	}
	if Skip(3, 10) != 20 {
		t.Fatalf("Skip = %d, want 20", Skip(3, 10))
	}
}
