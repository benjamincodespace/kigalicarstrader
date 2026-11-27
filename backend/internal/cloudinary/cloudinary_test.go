package cloudinary

import (
	"crypto/sha1"
	"encoding/hex"
	"testing"
)

func TestSignatureMatchesCloudinaryAlgorithm(t *testing.T) {
	s := New("demo", "key", "secret")
	params := map[string]string{"folder": "kigalicarstrader/vehicles", "timestamp": "1700000000"}
	want := sha1.Sum([]byte("folder=kigalicarstrader/vehicles&timestamp=1700000000secret"))
	if got := s.signature(params); got != hex.EncodeToString(want[:]) {
		t.Fatalf("signature = %s, want %s", got, hex.EncodeToString(want[:]))
	}
}

func TestSignUploadRequiresConfiguration(t *testing.T) {
	s := New("", "", "")
	if _, err := s.SignUpload("kigalicarstrader/vehicles", 5<<20); err == nil {
		t.Fatal("expected an error without credentials")
	}
}

func TestSignUploadReturnsRestrictedPolicy(t *testing.T) {
	s := New("demo", "key", "secret")
	params, err := s.SignUpload("kigalicarstrader/vehicles", 5<<20)
	if err != nil {
		t.Fatalf("sign: %v", err)
	}
	if params.CloudName != "demo" || params.APIKey != "key" {
		t.Fatalf("unexpected params: %+v", params)
	}
	if params.MaxBytes != 5<<20 {
		t.Fatalf("max bytes = %d", params.MaxBytes)
	}
	if len(params.AllowedFormats) == 0 {
		t.Fatal("expected allowed formats")
	}
	if params.Signature == "" {
		t.Fatal("expected a signature")
	}
}
