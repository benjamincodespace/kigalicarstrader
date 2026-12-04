package services

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"
)

// The Vercel monitor talks to the official REST API only. Nothing is stored:
// every response is what Vercel answered a moment ago, cached for a few seconds
// so polling the page cannot burn the token's rate limit.
var (
	// ErrVercelUnconfigured means the API is missing the Vercel environment.
	ErrVercelUnconfigured = errors.New("vercel is not configured")
	// ErrVercelToken means Vercel refused the token (expired, revoked, wrong scope).
	ErrVercelToken = errors.New("vercel rejected the token")
)

// vercelAPIBase is a variable so tests can point it at a fake server.
var vercelAPIBase = "https://api.vercel.com"

// VercelUpstreamError is any other non-2xx answer from Vercel.
type VercelUpstreamError struct {
	Status  int
	Message string
}

func (e *VercelUpstreamError) Error() string {
	return fmt.Sprintf("vercel answered %d: %s", e.Status, e.Message)
}

// VercelRateError carries how long Vercel asked us to wait.
type VercelRateError struct {
	RetryAfter time.Duration
}

func (e *VercelRateError) Error() string {
	return "vercel rate limit reached"
}

// VercelUnavailable explains a feature the plan, permissions or project setup do
// not expose, so the UI can say so instead of inventing numbers.
type VercelUnavailable struct {
	Available bool   `json:"available"`
	Reason    string `json:"reason,omitempty"`
}

// VercelDeployment is one deployment, normalised from Vercel's reply.
type VercelDeployment struct {
	ID            string `json:"id"`
	URL           string `json:"url"`
	Name          string `json:"name"`
	State         string `json:"state"`
	Environment   string `json:"environment"`
	Branch        string `json:"branch,omitempty"`
	CommitSHA     string `json:"commitSha,omitempty"`
	CommitMessage string `json:"commitMessage,omitempty"`
	CommitAuthor  string `json:"commitAuthor,omitempty"`
	Creator       string `json:"creator,omitempty"`
	Source        string `json:"source,omitempty"`
	CreatedAt     int64  `json:"createdAt"`
	ReadyAt       int64  `json:"readyAt,omitempty"`
}

// VercelOverview is the summary card set.
type VercelOverview struct {
	Project     string            `json:"project"`
	ProjectID   string            `json:"projectId"`
	Framework   string            `json:"framework,omitempty"`
	Window      int               `json:"window"`
	HasMore     bool              `json:"hasMore"`
	Total       int               `json:"total"`
	Ready       int               `json:"ready"`
	Failed      int               `json:"failed"`
	Building    int               `json:"building"`
	Canceled    int               `json:"canceled"`
	SuccessRate float64           `json:"successRate"`
	Latest      *VercelDeployment `json:"latest,omitempty"`
	FetchedAt   time.Time         `json:"fetchedAt"`
}

// VercelDeploymentQuery is the validated filter set from the page.
type VercelDeploymentQuery struct {
	State  string
	Target string
	Branch string
	Limit  int
	Until  int64
	Fresh  bool
}

// VercelDeploymentList is a page of deployment history.
type VercelDeploymentList struct {
	Items     []VercelDeployment `json:"items"`
	Next      int64              `json:"next,omitempty"`
	HasMore   bool               `json:"hasMore"`
	FetchedAt time.Time          `json:"fetchedAt"`
}

// BuildLogEntry is one line of build output.
type BuildLogEntry struct {
	Type    string `json:"type"`
	Created int64  `json:"created"`
	Text    string `json:"text"`
	Level   string `json:"level"`
}

// VercelBuildLog is a parsed build log with its error summary.
type VercelBuildLog struct {
	DeploymentID string          `json:"deploymentId"`
	Entries      []BuildLogEntry `json:"entries"`
	Errors       int             `json:"errors"`
	Warnings     int             `json:"warnings"`
	ExitCode     *int            `json:"exitCode,omitempty"`
	Truncated    bool            `json:"truncated"`
	FetchedAt    time.Time       `json:"fetchedAt"`
}

// RuntimeLogEntry is one runtime log row from a deployment.
type RuntimeLogEntry struct {
	Level     string `json:"level"`
	Message   string `json:"message"`
	Source    string `json:"source,omitempty"`
	Domain    string `json:"domain,omitempty"`
	Method    string `json:"method,omitempty"`
	Path      string `json:"path,omitempty"`
	Status    int    `json:"status,omitempty"`
	Timestamp int64  `json:"timestamp"`
}

// VercelRuntimeLogs is the runtime log answer, available or explained.
type VercelRuntimeLogs struct {
	VercelUnavailable
	DeploymentID string            `json:"deploymentId"`
	Entries      []RuntimeLogEntry `json:"entries"`
	FetchedAt    time.Time         `json:"fetchedAt"`
}

// VercelAnalyticsPoint is one row of an analytics breakdown.
type VercelAnalyticsPoint struct {
	Key       string `json:"key"`
	Pageviews int64  `json:"pageviews"`
	Visitors  int64  `json:"visitors"`
}

// VercelAnalytics is the Web Analytics answer plus what is not available.
type VercelAnalytics struct {
	VercelUnavailable
	Since         int64                  `json:"since"`
	Until         int64                  `json:"until"`
	Pageviews     int64                  `json:"pageviews"`
	Visitors      int64                  `json:"visitors"`
	Daily         []VercelAnalyticsPoint `json:"daily"`
	TopPages      []VercelAnalyticsPoint `json:"topPages"`
	Referrers     []VercelAnalyticsPoint `json:"referrers"`
	Countries     []VercelAnalyticsPoint `json:"countries"`
	Devices       []VercelAnalyticsPoint `json:"devices"`
	SpeedInsights VercelUnavailable      `json:"speedInsights"`
	FetchedAt     time.Time              `json:"fetchedAt"`
}

// VercelObservability answers the traffic tab. Vercel exposes request and status
// code data through Observability Plus only, so this is normally a clear
// "unavailable" with the reason, never invented traffic.
type VercelObservability struct {
	VercelUnavailable
	Scope     string    `json:"scope"`
	Notes     []string  `json:"notes"`
	FetchedAt time.Time `json:"fetchedAt"`
}

// ---- cache ----

type vercelCacheEntry struct {
	body []byte
	at   time.Time
}

var vercelCache = struct {
	sync.Mutex
	items map[string]vercelCacheEntry
}{items: make(map[string]vercelCacheEntry)}

func vercelCacheGet(key string, ttl time.Duration) ([]byte, bool) {
	vercelCache.Lock()
	defer vercelCache.Unlock()
	entry, ok := vercelCache.items[key]
	if !ok || time.Since(entry.at) > ttl {
		return nil, false
	}
	return entry.body, true
}

func vercelCacheSet(key string, body []byte) {
	vercelCache.Lock()
	defer vercelCache.Unlock()
	if len(vercelCache.items) > 200 {
		for k := range vercelCache.items {
			delete(vercelCache.items, k)
		}
	}
	vercelCache.items[key] = vercelCacheEntry{body: body, at: time.Now()}
}

// ---- client ----

type vercelClient struct {
	token     string
	projectID string
	teamID    string
	http      *http.Client
}

func (s *Service) vercel() (*vercelClient, error) {
	if !s.Cfg.VercelEnabled() {
		return nil, ErrVercelUnconfigured
	}
	return &vercelClient{
		token:     s.Cfg.VercelToken,
		projectID: s.Cfg.VercelProjectID,
		teamID:    s.Cfg.VercelTeamID,
		http:      &http.Client{Timeout: 20 * time.Second},
	}, nil
}

// get performs one Vercel request. The token is only ever in the Authorization
// header; it never appears in a URL, a cache key, an error or a log.
func (c *vercelClient) get(ctx context.Context, path string, query url.Values, ttl time.Duration, fresh bool) ([]byte, error) {
	if c.teamID != "" {
		query.Set("teamId", c.teamID)
	}
	endpoint := vercelAPIBase + path
	if len(query) > 0 {
		endpoint += "?" + query.Encode()
	}
	if !fresh {
		if body, ok := vercelCacheGet(endpoint, ttl); ok {
			return body, nil
		}
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+c.token)
	req.Header.Set("Accept", "application/json")

	res, err := c.http.Do(req)
	if err != nil {
		return nil, fmt.Errorf("could not reach the Vercel API: %w", err)
	}
	defer res.Body.Close()
	body, err := readLimited(res.Body, 8<<20)
	if err != nil {
		return nil, err
	}

	switch {
	case res.StatusCode >= 200 && res.StatusCode < 300:
		vercelCacheSet(endpoint, body)
		return body, nil
	case res.StatusCode == http.StatusUnauthorized || res.StatusCode == http.StatusForbidden:
		return nil, fmt.Errorf("%w: %s", ErrVercelToken, vercelMessage(body))
	case res.StatusCode == http.StatusTooManyRequests:
		return nil, &VercelRateError{RetryAfter: retryAfter(res.Header.Get("Retry-After"))}
	default:
		return nil, &VercelUpstreamError{Status: res.StatusCode, Message: vercelMessage(body)}
	}
}

func readLimited(r io.Reader, limit int64) ([]byte, error) {
	return io.ReadAll(io.LimitReader(r, limit))
}

func retryAfter(raw string) time.Duration {
	if seconds, err := strconv.Atoi(strings.TrimSpace(raw)); err == nil && seconds > 0 {
		return time.Duration(seconds) * time.Second
	}
	return time.Minute
}

// vercelMessage pulls Vercel's own reason out of an error body.
func vercelMessage(body []byte) string {
	var payload struct {
		Error struct {
			Message string `json:"message"`
			Code    string `json:"code"`
		} `json:"error"`
	}
	if json.Unmarshal(body, &payload) == nil && payload.Error.Message != "" {
		return truncateRunes(payload.Error.Message, 200)
	}
	return "unexpected reply"
}

// ---- deployments ----

var vercelStateNames = map[string]bool{
	"BUILDING": true, "ERROR": true, "INITIALIZING": true,
	"QUEUED": true, "READY": true, "CANCELED": true, "BLOCKED": true,
}

// deploymentsPath prefers the current list endpoint and remembers a working one.
var deploymentsPath = struct {
	sync.Mutex
	path string
}{path: ""}

func (c *vercelClient) listDeployments(ctx context.Context, query url.Values, fresh bool) ([]byte, error) {
	deploymentsPath.Lock()
	known := deploymentsPath.path
	deploymentsPath.Unlock()
	if known != "" {
		return c.get(ctx, known, query, 30*time.Second, fresh)
	}
	body, err := c.get(ctx, "/v7/deployments", query, 30*time.Second, fresh)
	if err == nil {
		deploymentsPath.Lock()
		deploymentsPath.path = "/v7/deployments"
		deploymentsPath.Unlock()
		return body, nil
	}
	var upstream *VercelUpstreamError
	if !errors.As(err, &upstream) || upstream.Status != http.StatusNotFound {
		return nil, err
	}
	body, err = c.get(ctx, "/v6/deployments", query, 30*time.Second, fresh)
	if err == nil {
		deploymentsPath.Lock()
		deploymentsPath.path = "/v6/deployments"
		deploymentsPath.Unlock()
	}
	return body, err
}

type vercelDeploymentReply struct {
	UID        string          `json:"uid"`
	ID         string          `json:"id"`
	Name       string          `json:"name"`
	URL        string          `json:"url"`
	State      string          `json:"state"`
	Target     json.RawMessage `json:"target"`
	Source     string          `json:"source"`
	Created    int64           `json:"created"`
	Ready      int64           `json:"ready"`
	BuildingAt int64           `json:"buildingAt"`
	Creator    struct {
		Username string `json:"username"`
		Email    string `json:"email"`
	} `json:"creator"`
	Meta map[string]string `json:"meta"`
}

type vercelDeploymentListReply struct {
	Deployments []vercelDeploymentReply `json:"deployments"`
	Pagination  struct {
		Count int   `json:"count"`
		Next  int64 `json:"next"`
	} `json:"pagination"`
}

func normaliseDeployment(raw vercelDeploymentReply) VercelDeployment {
	id := raw.UID
	if id == "" {
		id = raw.ID
	}
	target := ""
	if len(raw.Target) > 0 && string(raw.Target) != "null" {
		var asString string
		if json.Unmarshal(raw.Target, &asString) == nil {
			target = asString
		}
	}
	environment := "Preview"
	if strings.EqualFold(target, "production") {
		environment = "Production"
	} else if target != "" {
		environment = target
	}

	branch := firstMeta(raw.Meta, "githubCommitRef", "gitlabCommitRef", "bitbucketCommitRef", "gitCommitRef")
	sha := firstMeta(raw.Meta, "githubCommitSha", "gitlabCommitSha", "bitbucketCommitSha", "gitCommitSha")
	message := firstMeta(raw.Meta, "githubCommitMessage", "gitlabCommitMessage", "bitbucketCommitMessage", "gitCommitMessage")
	author := firstMeta(raw.Meta, "githubCommitAuthorLogin", "githubCommitAuthorName", "gitlabCommitAuthorLogin", "gitlabCommitAuthorName", "bitbucketCommitAuthorName")

	creator := raw.Creator.Username
	if creator == "" {
		creator = raw.Creator.Email
	}

	return VercelDeployment{
		ID:            id,
		URL:           linkURL(raw.URL),
		Name:          raw.Name,
		State:         raw.State,
		Environment:   environment,
		Branch:        branch,
		CommitSHA:     sha,
		CommitMessage: message,
		CommitAuthor:  author,
		Creator:       creator,
		Source:        raw.Source,
		CreatedAt:     raw.Created,
		ReadyAt:       raw.Ready,
	}
}

func firstMeta(meta map[string]string, keys ...string) string {
	for _, key := range keys {
		if value := strings.TrimSpace(meta[key]); value != "" {
			return value
		}
	}
	return ""
}

func linkURL(raw string) string {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return ""
	}
	if strings.HasPrefix(raw, "http://") || strings.HasPrefix(raw, "https://") {
		return raw
	}
	return "https://" + raw
}

// VercelOverview reads the newest deployments and the project name.
func (s *Service) VercelOverview(ctx context.Context, fresh bool) (*VercelOverview, error) {
	client, err := s.vercel()
	if err != nil {
		return nil, err
	}
	query := url.Values{}
	query.Set("projectId", client.projectID)
	query.Set("limit", "100")
	body, err := client.listDeployments(ctx, query, fresh)
	if err != nil {
		return nil, err
	}
	var reply vercelDeploymentListReply
	if err := json.Unmarshal(body, &reply); err != nil {
		return nil, fmt.Errorf("unexpected deployment list from Vercel")
	}

	overview := &VercelOverview{
		ProjectID: client.projectID,
		Window:    len(reply.Deployments),
		HasMore:   reply.Pagination.Next != 0,
		FetchedAt: time.Now().UTC(),
	}
	for _, raw := range reply.Deployments {
		deployment := normaliseDeployment(raw)
		overview.Total++
		switch deployment.State {
		case "READY":
			overview.Ready++
		case "ERROR":
			overview.Failed++
		case "CANCELED", "BLOCKED":
			overview.Canceled++
		case "BUILDING", "INITIALIZING", "QUEUED":
			overview.Building++
		}
		if overview.Latest == nil || deployment.CreatedAt > overview.Latest.CreatedAt {
			latest := deployment
			overview.Latest = &latest
		}
	}
	finished := overview.Ready + overview.Failed
	if finished > 0 {
		overview.SuccessRate = float64(overview.Ready) / float64(finished) * 100
	}

	// The project name comes from the project endpoint; a failure here only
	// costs the heading, never the numbers above.
	if projectBody, perr := client.get(ctx, "/v9/projects/"+url.PathEscape(client.projectID), url.Values{}, time.Minute, fresh); perr == nil {
		var project struct {
			Name      string `json:"name"`
			Framework string `json:"framework"`
		}
		if json.Unmarshal(projectBody, &project) == nil {
			overview.Project = project.Name
			overview.Framework = project.Framework
		}
	}
	if overview.Project == "" {
		overview.Project = client.projectID
	}
	return overview, nil
}

// VercelDeployments lists deployment history with validated filters.
func (s *Service) VercelDeployments(ctx context.Context, in VercelDeploymentQuery) (*VercelDeploymentList, error) {
	client, err := s.vercel()
	if err != nil {
		return nil, err
	}
	limit := in.Limit
	if limit <= 0 {
		limit = 20
	}
	if limit > 100 {
		limit = 100
	}
	query := url.Values{}
	query.Set("projectId", client.projectID)
	query.Set("limit", strconv.Itoa(limit))
	if state := strings.ToUpper(strings.TrimSpace(in.State)); state != "" && vercelStateNames[state] {
		query.Set("state", state)
	}
	if target := strings.ToLower(strings.TrimSpace(in.Target)); target == "production" || target == "preview" {
		query.Set("target", target)
	}
	if branch := strings.TrimSpace(in.Branch); branch != "" {
		query.Set("branch", truncateRunes(branch, 100))
	}
	if in.Until > 0 {
		query.Set("until", strconv.FormatInt(in.Until, 10))
	}

	body, err := client.listDeployments(ctx, query, in.Fresh)
	if err != nil {
		return nil, err
	}
	var reply vercelDeploymentListReply
	if err := json.Unmarshal(body, &reply); err != nil {
		return nil, fmt.Errorf("unexpected deployment list from Vercel")
	}
	list := &VercelDeploymentList{
		Items:     make([]VercelDeployment, 0, len(reply.Deployments)),
		Next:      reply.Pagination.Next,
		HasMore:   reply.Pagination.Next != 0,
		FetchedAt: time.Now().UTC(),
	}
	for _, raw := range reply.Deployments {
		list.Items = append(list.Items, normaliseDeployment(raw))
	}
	return list, nil
}

// VercelDeployment reads one deployment.
func (s *Service) VercelDeployment(ctx context.Context, id string, fresh bool) (*VercelDeployment, error) {
	client, err := s.vercel()
	if err != nil {
		return nil, err
	}
	id = strings.TrimSpace(id)
	if id == "" || strings.ContainsAny(id, "/\\ ") {
		return nil, ErrInvalid
	}
	body, err := client.get(ctx, "/v13/deployments/"+url.PathEscape(id), url.Values{}, 30*time.Second, fresh)
	if err != nil {
		return nil, err
	}
	var raw vercelDeploymentReply
	if err := json.Unmarshal(body, &raw); err != nil {
		return nil, fmt.Errorf("unexpected deployment from Vercel")
	}
	deployment := normaliseDeployment(raw)
	return &deployment, nil
}

// ---- logs ----

// VercelBuildLogs reads the build output of a deployment. Vercel streams the
// events as newline-delimited JSON on /v3/deployments/{id}/events.
func (s *Service) VercelBuildLogs(ctx context.Context, id string, fresh bool) (*VercelBuildLog, error) {
	client, err := s.vercel()
	if err != nil {
		return nil, err
	}
	id = strings.TrimSpace(id)
	if id == "" || strings.ContainsAny(id, "/\\ ") {
		return nil, ErrInvalid
	}
	query := url.Values{}
	query.Set("builds", "1")
	query.Set("limit", "-1")
	body, err := client.get(ctx, "/v3/deployments/"+url.PathEscape(id)+"/events", query, time.Minute, fresh)
	if err != nil {
		return nil, err
	}
	log := parseBuildLogs(id, body)
	return log, nil
}

// parseBuildLogs turns the NDJSON build stream into entries and counts.
func parseBuildLogs(deploymentID string, body []byte) *VercelBuildLog {
	log := &VercelBuildLog{DeploymentID: deploymentID, FetchedAt: time.Now().UTC()}
	scanner := bufio.NewScanner(bytes.NewReader(body))
	scanner.Buffer(make([]byte, 0, 64<<10), 1<<20)

	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || line == "{" {
			continue
		}
		var event struct {
			Type    string `json:"type"`
			Created int64  `json:"created"`
			Text    string `json:"text"`
			Payload struct {
				Text string `json:"text"`
				Code *int   `json:"code"`
			} `json:"payload"`
		}
		if json.Unmarshal([]byte(line), &event) != nil {
			// Some builds emit plain text lines; keep them readable.
			entry := BuildLogEntry{Type: "stdout", Text: line, Level: levelFor("stdout", line)}
			log.Entries = append(log.Entries, entry)
			continue
		}
		text := event.Text
		if strings.TrimSpace(text) == "" {
			text = event.Payload.Text
		}
		if event.Type == "exit" && event.Payload.Code != nil {
			code := *event.Payload.Code
			log.ExitCode = &code
		}
		if strings.TrimSpace(text) == "" {
			continue
		}
		level := levelFor(event.Type, text)
		switch level {
		case "error":
			log.Errors++
		case "warning":
			log.Warnings++
		}
		if len(log.Entries) >= 2000 {
			log.Truncated = true
			continue
		}
		log.Entries = append(log.Entries, BuildLogEntry{
			Type:    event.Type,
			Created: event.Created,
			Text:    text,
			Level:   level,
		})
	}
	return log
}

// levelFor classifies a build line without pretending to be a compiler: stderr
// and error words are errors, "warn" is a warning, everything else is output.
func levelFor(kind, text string) string {
	lower := strings.ToLower(text)
	if kind == "stderr" || kind == "error" {
		return "error"
	}
	if strings.Contains(lower, "error") || strings.Contains(lower, "failed") || strings.Contains(lower, "exception") {
		return "error"
	}
	if strings.Contains(lower, "warn") {
		return "warning"
	}
	return "info"
}

// VercelRuntimeLogs reads runtime logs for a deployment. The endpoint streams
// NDJSON; when the plan or token cannot read it, the answer says so.
func (s *Service) VercelRuntimeLogs(ctx context.Context, deploymentID string, fresh bool) (*VercelRuntimeLogs, error) {
	client, err := s.vercel()
	if err != nil {
		return nil, err
	}
	deploymentID = strings.TrimSpace(deploymentID)
	if deploymentID == "" || strings.ContainsAny(deploymentID, "/\\ ") {
		return nil, ErrInvalid
	}
	path := "/v1/projects/" + url.PathEscape(client.projectID) + "/deployments/" + url.PathEscape(deploymentID) + "/runtime-logs"
	body, err := client.get(ctx, path, url.Values{}, 30*time.Second, fresh)
	if err != nil {
		// A token without logs scope is a permission answer, not a failure: the
		// page explains it instead of showing an error.
		if errors.Is(err, ErrVercelToken) {
			return &VercelRuntimeLogs{
				VercelUnavailable: VercelUnavailable{Available: false, Reason: "This token cannot read runtime logs. Give it access to this project's logs, or read them in the Vercel dashboard."},
				DeploymentID:      deploymentID,
				Entries:           []RuntimeLogEntry{},
				FetchedAt:         time.Now().UTC(),
			}, nil
		}
		var upstream *VercelUpstreamError
		if errors.As(err, &upstream) && (upstream.Status == http.StatusNotFound || upstream.Status == http.StatusPaymentRequired) {
			return &VercelRuntimeLogs{
				VercelUnavailable: VercelUnavailable{Available: false, Reason: runtimeUnavailableReason(upstream)},
				DeploymentID:      deploymentID,
				Entries:           []RuntimeLogEntry{},
				FetchedAt:         time.Now().UTC(),
			}, nil
		}
		return nil, err
	}
	logs := &VercelRuntimeLogs{
		VercelUnavailable: VercelUnavailable{Available: true},
		DeploymentID:      deploymentID,
		Entries:           parseRuntimeLogs(body),
		FetchedAt:         time.Now().UTC(),
	}
	if len(logs.Entries) == 0 {
		logs.Reason = "No runtime logs for this deployment in the last hour."
	}
	return logs, nil
}

func runtimeUnavailableReason(err *VercelUpstreamError) string {
	switch err.Status {
	case http.StatusPaymentRequired:
		return "Runtime logs require a plan with observability access on this project."
	default:
		return "Runtime logs are not available for this deployment: " + err.Message
	}
}

func parseRuntimeLogs(body []byte) []RuntimeLogEntry {
	entries := make([]RuntimeLogEntry, 0, 64)
	scanner := bufio.NewScanner(bytes.NewReader(body))
	scanner.Buffer(make([]byte, 0, 64<<10), 1<<20)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || line == "{" {
			continue
		}
		var raw struct {
			Level              string `json:"level"`
			Message            string `json:"message"`
			Source             string `json:"source"`
			Domain             string `json:"domain"`
			RequestMethod      string `json:"requestMethod"`
			RequestPath        string `json:"requestPath"`
			ResponseStatusCode int    `json:"responseStatusCode"`
			TimestampInMs      int64  `json:"timestampInMs"`
		}
		if json.Unmarshal([]byte(line), &raw) != nil {
			continue
		}
		if raw.Message == "" {
			continue
		}
		if len(entries) >= 500 {
			break
		}
		entries = append(entries, RuntimeLogEntry{
			Level:     strings.ToLower(raw.Level),
			Message:   raw.Message,
			Source:    raw.Source,
			Domain:    raw.Domain,
			Method:    raw.RequestMethod,
			Path:      raw.RequestPath,
			Status:    raw.ResponseStatusCode,
			Timestamp: raw.TimestampInMs,
		})
	}
	return entries
}

// ---- analytics ----

const (
	speedInsightsReason = "Speed Insights has no public REST endpoint: Core Web Vitals are shown in the Vercel dashboard, with the full breakdown on Speed Insights Plus."
	observabilityReason = "Request counts, HTTP status codes and bandwidth come from Vercel Observability, which needs Observability Plus on a Pro or Enterprise team; this project's API access does not expose it."
)

// VercelAnalytics reads Web Analytics for the last `days` days.
func (s *Service) VercelAnalytics(ctx context.Context, days int, fresh bool) (*VercelAnalytics, error) {
	client, err := s.vercel()
	if err != nil {
		return nil, err
	}
	if days < 1 || days > 30 {
		days = 7
	}
	until := time.Now().UTC()
	since := until.AddDate(0, 0, -days)
	analytics := &VercelAnalytics{
		VercelUnavailable: VercelUnavailable{Available: true},
		Since:             since.UnixMilli(),
		Until:             until.UnixMilli(),
		Daily:             []VercelAnalyticsPoint{},
		TopPages:          []VercelAnalyticsPoint{},
		Referrers:         []VercelAnalyticsPoint{},
		Countries:         []VercelAnalyticsPoint{},
		Devices:           []VercelAnalyticsPoint{},
		SpeedInsights:     VercelUnavailable{Available: false, Reason: speedInsightsReason},
		FetchedAt:         time.Now().UTC(),
	}

	base := url.Values{}
	base.Set("projectId", client.projectID)
	base.Set("since", strconv.FormatInt(analytics.Since, 10))
	base.Set("until", strconv.FormatInt(analytics.Until, 10))

	// Totals first: if this call is refused, Web Analytics itself is unavailable.
	countBody, err := client.get(ctx, "/v1/query/web-analytics/visits/count", cloneValues(base), 5*time.Minute, fresh)
	if err != nil {
		var upstream *VercelUpstreamError
		if errors.As(err, &upstream) {
			analytics.VercelUnavailable = VercelUnavailable{Available: false, Reason: analyticsUnavailableReason(upstream)}
			return analytics, nil
		}
		return nil, err
	}
	if total, ok := parseAnalyticsTotals(countBody); ok {
		analytics.Pageviews = total.Pageviews
		analytics.Visitors = total.Visitors
	}

	// Each breakdown is independent: one refusal must not blank the others.
	load := func(dimension string, limit int, dst *[]VercelAnalyticsPoint) {
		query := cloneValues(base)
		query.Set("by", dimension)
		query.Set("limit", strconv.Itoa(limit))
		body, berr := client.get(ctx, "/v1/query/web-analytics/visits/aggregate", query, 5*time.Minute, fresh)
		if berr != nil {
			return
		}
		*dst = parseAnalyticsRows(body, dimension)
	}
	load("day", 31, &analytics.Daily)
	load("requestPath", 10, &analytics.TopPages)
	load("referrerHostname", 10, &analytics.Referrers)
	load("country", 10, &analytics.Countries)
	load("deviceType", 5, &analytics.Devices)
	return analytics, nil
}

func analyticsUnavailableReason(err *VercelUpstreamError) string {
	switch err.Status {
	case http.StatusBadRequest, http.StatusNotFound:
		return "Web Analytics is not enabled for this project, or this token cannot read it: " + err.Message
	case http.StatusForbidden:
		return "This token cannot read Web Analytics. Give it project access, or view the data in the Vercel dashboard."
	default:
		return "Web Analytics is not available: " + err.Message
	}
}

func cloneValues(in url.Values) url.Values {
	out := url.Values{}
	for key, values := range in {
		for _, value := range values {
			out.Add(key, value)
		}
	}
	return out
}

func parseAnalyticsTotals(body []byte) (VercelAnalyticsPoint, bool) {
	var payload struct {
		Data map[string]any `json:"data"`
	}
	if json.Unmarshal(body, &payload) != nil || payload.Data == nil {
		return VercelAnalyticsPoint{}, false
	}
	return VercelAnalyticsPoint{
		Pageviews: toInt64(payload.Data["pageviews"]),
		Visitors:  toInt64(payload.Data["visitors"]),
	}, true
}

// parseAnalyticsRows reads the aggregate rows whatever dimension was asked for.
func parseAnalyticsRows(body []byte, dimension string) []VercelAnalyticsPoint {
	var payload struct {
		Data []map[string]any `json:"data"`
	}
	if json.Unmarshal(body, &payload) != nil {
		return []VercelAnalyticsPoint{}
	}
	rows := make([]VercelAnalyticsPoint, 0, len(payload.Data))
	for _, row := range payload.Data {
		key := ""
		if value, ok := row[dimension]; ok {
			key = fmt.Sprint(value)
		} else {
			for name, value := range row {
				if name == "pageviews" || name == "visitors" || name == "count" || name == "version" {
					continue
				}
				key = fmt.Sprint(value)
				break
			}
		}
		rows = append(rows, VercelAnalyticsPoint{
			Key:       key,
			Pageviews: toInt64(row["pageviews"]),
			Visitors:  toInt64(row["visitors"]),
		})
	}
	return rows
}

func toInt64(value any) int64 {
	switch typed := value.(type) {
	case float64:
		return int64(typed)
	case int64:
		return typed
	case string:
		n, _ := strconv.ParseInt(typed, 10, 64)
		return n
	default:
		return 0
	}
}

// VercelObservability explains what Vercel will and will not expose for traffic,
// and keeps the two systems apart: the Next.js frontend runs on Vercel, the Go
// API runs on Render and its traffic never appears in these numbers.
func (s *Service) VercelObservability(ctx context.Context, fresh bool) (*VercelObservability, error) {
	client, err := s.vercel()
	if err != nil {
		return nil, err
	}
	observability := &VercelObservability{
		VercelUnavailable: VercelUnavailable{Available: false, Reason: observabilityReason},
		Scope:             "Vercel frontend only: " + client.projectID + " (the Go API on Render is not included)",
		Notes: []string{
			"Page views and visitors on this page come from Vercel Web Analytics.",
			"The Go API (cars-trader backend on Render) keeps its own request logs; they are not Vercel traffic.",
			"4xx and 5xx counts by route require Observability Plus, which this token cannot query.",
		},
		FetchedAt: time.Now().UTC(),
	}
	return observability, nil
}
