package b2

import (
	"context"
	"testing"
)

func TestDiagnoseReportsMissingConfiguration(t *testing.T) {
	svc := New("", "", "", "", "")
	report := svc.Diagnose(context.Background())
	if report.Configured {
		t.Fatal("an empty service must not report itself configured")
	}
	if len(report.Variables) != 5 {
		t.Fatalf("variables = %d, want 5", len(report.Variables))
	}
	for _, variable := range report.Variables {
		if variable.Set {
			t.Errorf("%s reported as set on an empty service", variable.Name)
		}
	}
	if report.Upload.Attempted {
		t.Error("no upload may be attempted without credentials")
	}
	if report.Host.Name != "" {
		t.Errorf("host = %q, want empty when unconfigured", report.Host.Name)
	}
}

// A partially configured service is treated as unconfigured: without a region
// the endpoint cannot be built, so nothing can be signed or probed.
func TestDiagnoseRequiresEveryValue(t *testing.T) {
	svc := New("key", "secret", "bucket", "", "")
	report := svc.Diagnose(context.Background())
	if report.Configured {
		t.Fatal("a missing region must keep the service unconfigured")
	}
	if report.Upload.Attempted {
		t.Error("no upload may be attempted without a region")
	}
	byName := map[string]bool{}
	for _, variable := range report.Variables {
		byName[variable.Name] = variable.Set
	}
	if !byName["B2_KEY_ID"] || !byName["B2_APPLICATION_KEY"] || !byName["B2_BUCKET"] {
		t.Errorf("set values not reported: %+v", report.Variables)
	}
	if byName["B2_REGION"] {
		t.Error("B2_REGION reported as set while it is empty")
	}
}

func TestNilServiceDiagnoseIsSafe(t *testing.T) {
	var svc *Service
	report := svc.Diagnose(context.Background())
	if report.Configured || len(report.Variables) != 5 {
		t.Fatalf("report = %+v", report)
	}
}
