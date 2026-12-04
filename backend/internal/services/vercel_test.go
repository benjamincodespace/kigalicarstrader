package services

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/kigalicarstrader/backend/internal/config"
)

// fakeVercel starts a server that stands in for api.vercel.com and points the
// client at it for the duration of one test.
func fakeVercel(t *testing.T, handler http.HandlerFunc) *int32 {
	t.Helper()
	var hits int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&hits, 1)
		if r.Header.Get("Authorization") != "Bearer test-token" {
			t.Errorf("missing bearer token on %s", r.URL.Path)
		}
		if r.URL.Query().Get("teamId") != "team_1" {
			t.Errorf("missing teamId on %s", r.URL.Path)
		}
		handler(w, r)
	}))
	previous := vercelAPIBase
	vercelAPIBase = server.URL
	vercelCache.Lock()
	vercelCache.items = map[string]vercelCacheEntry{}
	vercelCache.Unlock()
	deploymentsPath.Lock()
	deploymentsPath.path = ""
	deploymentsPath.Unlock()
	t.Cleanup(func() {
		server.Close()
		vercelAPIBase = previous
	})
	return &hits
}

func vercelService() *Service {
	return &Service{Cfg: &config.Config{
		VercelToken:     "test-token",
		VercelProjectID: "prj_1",
		VercelTeamID:    "team_1",
	}}
}

func TestVercelUnconfigured(t *testing.T) {
	svc := &Service{Cfg: &config.Config{}}
	if _, err := svc.VercelOverview(context.Background(), false); !errors.Is(err, ErrVercelUnconfigured) {
		t.Fatalf("err = %v, want ErrVercelUnconfigured", err)
	}
}

func TestVercelOverviewCounts(t *testing.T) {
	body := `{
		"deployments": [
			{"uid":"dpl_a","url":"a.vercel.app","state":"READY","target":"production","created":3000,"ready":3100,
			 "meta":{"githubCommitRef":"main","githubCommitSha":"abc123","githubCommitMessage":"Fix listing price"}},
			{"uid":"dpl_b","url":"b.vercel.app","state":"ERROR","target":null,"created":2000,
			 "meta":{"githubCommitRef":"dev","githubCommitMessage":"Try layout"}},
			{"uid":"dpl_c","url":"c.vercel.app","state":"BUILDING","created":1000}
		],
		"pagination": {"count": 3, "next": 999}
	}`
	fakeVercel(t, func(w http.ResponseWriter, r *http.Request) {
		switch {
		case strings.HasSuffix(r.URL.Path, "/deployments"):
			if r.URL.Query().Get("projectId") != "prj_1" || r.URL.Query().Get("limit") != "100" {
				t.Errorf("unexpected deployment query: %s", r.URL.RawQuery)
			}
			_, _ = w.Write([]byte(body))
		case strings.HasPrefix(r.URL.Path, "/v9/projects/"):
			_, _ = w.Write([]byte(`{"name":"kigalicarstrader","framework":"nextjs"}`))
		default:
			t.Errorf("unexpected path %s", r.URL.Path)
		}
	})

	overview, err := vercelService().VercelOverview(context.Background(), false)
	if err != nil {
		t.Fatal(err)
	}
	if overview.Total != 3 || overview.Ready != 1 || overview.Failed != 1 || overview.Building != 1 {
		t.Fatalf("counts = %+v", overview)
	}
	if overview.SuccessRate != 50 {
		t.Fatalf("success rate = %v, want 50", overview.SuccessRate)
	}
	if !overview.HasMore || overview.Project != "kigalicarstrader" || overview.Framework != "nextjs" {
		t.Fatalf("overview = %+v", overview)
	}
	if overview.Latest == nil || overview.Latest.ID != "dpl_a" || overview.Latest.Environment != "Production" {
		t.Fatalf("latest = %+v", overview.Latest)
	}
	if overview.Latest.Branch != "main" || overview.Latest.CommitSHA != "abc123" || overview.Latest.CommitMessage != "Fix listing price" {
		t.Fatalf("git fields = %+v", overview.Latest)
	}
}

func TestVercelDeploymentsValidatesFilters(t *testing.T) {
	fakeVercel(t, func(w http.ResponseWriter, r *http.Request) {
		query := r.URL.Query()
		if query.Get("state") != "ERROR" || query.Get("target") != "production" || query.Get("branch") != "main" {
			t.Errorf("filters not forwarded: %s", r.URL.RawQuery)
		}
		if query.Get("limit") != "50" || query.Get("until") != "1700000000000" {
			t.Errorf("paging not forwarded: %s", r.URL.RawQuery)
		}
		_, _ = w.Write([]byte(`{"deployments":[{"uid":"dpl_x","state":"ERROR","created":5}],"pagination":{"next":42}}`))
	})
	list, err := vercelService().VercelDeployments(context.Background(), VercelDeploymentQuery{
		State: "error", Target: "production", Branch: "main", Limit: 50, Until: 1700000000000,
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(list.Items) != 1 || !list.HasMore || list.Next != 42 {
		t.Fatalf("list = %+v", list)
	}
}

func TestVercelDeploymentsDropsUnknownState(t *testing.T) {
	fakeVercel(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("state") != "" {
			t.Errorf("unknown state should not be forwarded: %s", r.URL.RawQuery)
		}
		_, _ = w.Write([]byte(`{"deployments":[]}`))
	})
	if _, err := vercelService().VercelDeployments(context.Background(), VercelDeploymentQuery{State: "exploded", Limit: 500}); err != nil {
		t.Fatal(err)
	}
}

func TestVercelBuildLogsParse(t *testing.T) {
	stream := strings.Join([]string{
		`{"type":"stdout","created":1,"payload":{"text":"Running build in Washington, D.C."}}`,
		`{"type":"stdout","created":2,"payload":{"text":"Compiled successfully"}}`,
		`{"type":"stderr","created":3,"payload":{"text":"Type error: Property does not exist"}}`,
		`{"type":"stdout","created":4,"payload":{"text":"warning: unused variable"}}`,
		`{"type":"exit","created":5,"payload":{"code":1}}`,
	}, "\n")
	fakeVercel(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v3/deployments/dpl_1/events" {
			t.Errorf("path = %s", r.URL.Path)
		}
		if r.URL.Query().Get("builds") != "1" {
			t.Errorf("builds flag missing: %s", r.URL.RawQuery)
		}
		_, _ = w.Write([]byte(stream))
	})
	log, err := vercelService().VercelBuildLogs(context.Background(), "dpl_1", false)
	if err != nil {
		t.Fatal(err)
	}
	if len(log.Entries) != 4 {
		t.Fatalf("entries = %d, want 4", len(log.Entries))
	}
	if log.Errors != 1 || log.Warnings != 1 {
		t.Fatalf("errors/warnings = %d/%d", log.Errors, log.Warnings)
	}
	if log.ExitCode == nil || *log.ExitCode != 1 {
		t.Fatalf("exit code = %v", log.ExitCode)
	}
	if log.Entries[0].Level != "info" || log.Entries[2].Level != "error" {
		t.Fatalf("levels = %+v", log.Entries)
	}
}

func TestVercelRuntimeLogsUnavailable(t *testing.T) {
	fakeVercel(t, func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusForbidden)
		_, _ = w.Write([]byte(`{"error":{"message":"Not authorized"}}`))
	})
	logs, err := vercelService().VercelRuntimeLogs(context.Background(), "dpl_1", false)
	if err != nil {
		t.Fatal(err)
	}
	if logs.Available || logs.Reason == "" {
		t.Fatalf("logs = %+v, want unavailable with a reason", logs)
	}
}

func TestVercelRuntimeLogsParse(t *testing.T) {
	stream := strings.Join([]string{
		`{"level":"error","message":"TypeError: boom","source":"lambda","timestampInMs":1700,"requestPath":"/api/v1/cars","requestMethod":"GET","responseStatusCode":500}`,
		`{"level":"info","message":"ok","timestampInMs":1800}`,
	}, "\n")
	fakeVercel(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/projects/prj_1/deployments/dpl_1/runtime-logs" {
			t.Errorf("path = %s", r.URL.Path)
		}
		_, _ = w.Write([]byte(stream))
	})
	logs, err := vercelService().VercelRuntimeLogs(context.Background(), "dpl_1", false)
	if err != nil {
		t.Fatal(err)
	}
	if !logs.Available || len(logs.Entries) != 2 {
		t.Fatalf("logs = %+v", logs)
	}
	if logs.Entries[0].Status != 500 || logs.Entries[0].Level != "error" || logs.Entries[0].Path != "/api/v1/cars" {
		t.Fatalf("entry = %+v", logs.Entries[0])
	}
}

func TestVercelAnalytics(t *testing.T) {
	fakeVercel(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/v1/query/web-analytics/visits/count":
			_, _ = w.Write([]byte(`{"data":{"pageviews":1250,"visitors":980}}`))
		case "/v1/query/web-analytics/visits/aggregate":
			switch r.URL.Query().Get("by") {
			case "day":
				_, _ = w.Write([]byte(`{"data":[{"day":"2026-12-01","pageviews":700,"visitors":500},{"day":"2026-12-02","pageviews":550,"visitors":480}]}`))
			case "requestPath":
				_, _ = w.Write([]byte(`{"data":[{"requestPath":"/cars","pageviews":600,"visitors":400}]}`))
			default:
				_, _ = w.Write([]byte(`{"data":[]}`))
			}
		default:
			t.Errorf("unexpected path %s", r.URL.Path)
		}
	})
	analytics, err := vercelService().VercelAnalytics(context.Background(), 7, false)
	if err != nil {
		t.Fatal(err)
	}
	if !analytics.Available || analytics.Pageviews != 1250 || analytics.Visitors != 980 {
		t.Fatalf("analytics = %+v", analytics)
	}
	if len(analytics.Daily) != 2 || analytics.Daily[0].Key != "2026-12-01" || analytics.Daily[0].Pageviews != 700 {
		t.Fatalf("daily = %+v", analytics.Daily)
	}
	if len(analytics.TopPages) != 1 || analytics.TopPages[0].Key != "/cars" {
		t.Fatalf("top pages = %+v", analytics.TopPages)
	}
	if analytics.SpeedInsights.Available || analytics.SpeedInsights.Reason == "" {
		t.Fatalf("speed insights = %+v, want an honest unavailable", analytics.SpeedInsights)
	}
}

func TestVercelAnalyticsUnavailable(t *testing.T) {
	fakeVercel(t, func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNotFound)
		_, _ = w.Write([]byte(`{"error":{"message":"Web Analytics is not enabled"}}`))
	})
	analytics, err := vercelService().VercelAnalytics(context.Background(), 7, false)
	if err != nil {
		t.Fatal(err)
	}
	if analytics.Available || !strings.Contains(analytics.Reason, "Web Analytics") {
		t.Fatalf("analytics = %+v", analytics)
	}
}

func TestVercelRateLimit(t *testing.T) {
	fakeVercel(t, func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Retry-After", "30")
		w.WriteHeader(http.StatusTooManyRequests)
		_, _ = w.Write([]byte(`{"error":{"message":"rate limited"}}`))
	})
	_, err := vercelService().VercelDeployments(context.Background(), VercelDeploymentQuery{})
	var rate *VercelRateError
	if !errors.As(err, &rate) || rate.RetryAfter != 30*time.Second {
		t.Fatalf("err = %v, want a 30s rate error", err)
	}
}

func TestVercelTokenRejected(t *testing.T) {
	fakeVercel(t, func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{"error":{"message":"Invalid token"}}`))
	})
	if _, err := vercelService().VercelDeployments(context.Background(), VercelDeploymentQuery{}); !errors.Is(err, ErrVercelToken) {
		t.Fatalf("err = %v, want ErrVercelToken", err)
	}
}

func TestVercelOverviewCachesRepeatedCalls(t *testing.T) {
	hits := fakeVercel(t, func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/v9/projects/") {
			_, _ = w.Write([]byte(`{"name":"kigalicarstrader"}`))
			return
		}
		_, _ = w.Write([]byte(`{"deployments":[{"uid":"dpl_a","state":"READY","created":1}]}`))
	})
	svc := vercelService()
	for i := 0; i < 3; i++ {
		if _, err := svc.VercelOverview(context.Background(), false); err != nil {
			t.Fatal(err)
		}
	}
	// One list + one project call, then cache: polling must not re-hit Vercel.
	if got := atomic.LoadInt32(hits); got != 2 {
		t.Fatalf("vercel hits = %d, want 2", got)
	}
	// A manual refresh is allowed to go to Vercel again.
	if _, err := svc.VercelOverview(context.Background(), true); err != nil {
		t.Fatal(err)
	}
	if got := atomic.LoadInt32(hits); got != 4 {
		t.Fatalf("vercel hits after refresh = %d, want 4", got)
	}
}

func TestVercelObservabilityIsHonest(t *testing.T) {
	observability, err := vercelService().VercelObservability(context.Background(), false)
	if err != nil {
		t.Fatal(err)
	}
	if observability.Available || observability.Reason == "" {
		t.Fatalf("observability = %+v", observability)
	}
	if !strings.Contains(observability.Scope, "Render") {
		t.Fatalf("scope should separate Vercel from Render: %q", observability.Scope)
	}
	_ = json.Valid([]byte(`{}`))
}

// A personal Vercel account has no team: the request must simply leave teamId
// out, and deployment retrieval must work with token + project id alone.
func TestVercelPersonalAccountOmitsTeamID(t *testing.T) {
	var sawTeamID bool
	var sawAuth string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Has("teamId") {
			sawTeamID = true
		}
		sawAuth = r.Header.Get("Authorization")
		switch {
		case strings.HasSuffix(r.URL.Path, "/deployments"):
			if r.URL.Query().Get("projectId") != "prj_personal" {
				t.Errorf("projectId = %q", r.URL.Query().Get("projectId"))
			}
			_, _ = w.Write([]byte(`{"deployments":[{"uid":"dpl_personal","state":"READY","target":"production","created":10}],"pagination":{"count":1}}`))
		case strings.HasPrefix(r.URL.Path, "/v9/projects/"):
			_, _ = w.Write([]byte(`{"name":"my-cars-trader","framework":"nextjs"}`))
		default:
			t.Errorf("unexpected path %s", r.URL.Path)
		}
	}))
	previous := vercelAPIBase
	vercelAPIBase = server.URL
	vercelCache.Lock()
	vercelCache.items = map[string]vercelCacheEntry{}
	vercelCache.Unlock()
	deploymentsPath.Lock()
	deploymentsPath.path = ""
	deploymentsPath.Unlock()
	t.Cleanup(func() {
		server.Close()
		vercelAPIBase = previous
	})

	svc := &Service{Cfg: &config.Config{
		VercelToken:     "personal-token",
		VercelProjectID: "prj_personal",
		// no VercelTeamID: a personal account
	}}
	if !svc.Cfg.VercelEnabled() {
		t.Fatal("a personal account with token + project id must be enabled")
	}
	overview, err := svc.VercelOverview(context.Background(), false)
	if err != nil {
		t.Fatal(err)
	}
	if sawTeamID {
		t.Fatal("teamId must not be sent without VERCEL_TEAM_ID")
	}
	if sawAuth != "Bearer personal-token" {
		t.Fatalf("authorization = %q", sawAuth)
	}
	if overview.Total != 1 || overview.Ready != 1 || overview.Project != "my-cars-trader" {
		t.Fatalf("overview = %+v", overview)
	}
	if overview.Latest == nil || overview.Latest.Environment != "Production" {
		t.Fatalf("latest = %+v", overview.Latest)
	}
}

// A team account still sends teamId, so nothing regressed for teams.
func TestVercelTeamAccountSendsTeamID(t *testing.T) {
	var sawTeamID string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		sawTeamID = r.URL.Query().Get("teamId")
		_, _ = w.Write([]byte(`{"deployments":[]}`))
	}))
	previous := vercelAPIBase
	vercelAPIBase = server.URL
	vercelCache.Lock()
	vercelCache.items = map[string]vercelCacheEntry{}
	vercelCache.Unlock()
	deploymentsPath.Lock()
	deploymentsPath.path = ""
	deploymentsPath.Unlock()
	t.Cleanup(func() {
		server.Close()
		vercelAPIBase = previous
	})
	svc := &Service{Cfg: &config.Config{VercelToken: "t", VercelProjectID: "prj_1", VercelTeamID: "team_9"}}
	if _, err := svc.VercelDeployments(context.Background(), VercelDeploymentQuery{}); err != nil {
		t.Fatal(err)
	}
	if sawTeamID != "team_9" {
		t.Fatalf("teamId = %q, want team_9", sawTeamID)
	}
}
