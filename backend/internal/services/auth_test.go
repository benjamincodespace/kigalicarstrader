package services

import (
	"context"
	"errors"
	"testing"

	"github.com/kigalicarstrader/backend/internal/config"
)

// Nothing in these cases reaches the database: both guards answer before any
// store call, so a zero Store is enough.
func TestRegisterAdminGuards(t *testing.T) {
	tests := []struct {
		name       string
		configured string
		provided   string
		want       error
	}{
		{name: "disabled when no key is configured", configured: "", provided: "anything", want: ErrDisabled},
		{name: "rejects a wrong key", configured: "owner-secret", provided: "guess", want: ErrSuperKey},
		{name: "rejects an empty key", configured: "owner-secret", provided: "", want: ErrSuperKey},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			svc := &Service{Cfg: &config.Config{AdminSuperKey: tt.configured}}
			_, err := svc.RegisterAdmin(context.Background(), "Owner", "0788000000", "Password123!", tt.provided)
			if !errors.Is(err, tt.want) {
				t.Fatalf("RegisterAdmin error = %v, want %v", err, tt.want)
			}
		})
	}
}
