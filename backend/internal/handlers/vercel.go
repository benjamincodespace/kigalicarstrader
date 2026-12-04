package handlers

import (
	"errors"
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"

	"github.com/kigalicarstrader/backend/internal/services"
	"github.com/kigalicarstrader/backend/internal/utils"
)

// The Vercel monitor is admin-only through the existing admin group. These
// handlers only translate HTTP to the service; no credential ever leaves the API.

func freshRequested(c *gin.Context) bool {
	value := c.Query("fresh")
	return value == "1" || value == "true"
}

// VercelOverview summarises the newest deployments of the project.
func (h *Handler) VercelOverview(c *gin.Context) {
	overview, err := h.Svc.VercelOverview(c.Request.Context(), freshRequested(c))
	if err != nil {
		vercelFail(c, err)
		return
	}
	utils.OK(c, overview)
}

// VercelDeployments lists deployment history with filters.
func (h *Handler) VercelDeployments(c *gin.Context) {
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "20"))
	until, _ := strconv.ParseInt(c.DefaultQuery("until", "0"), 10, 64)
	list, err := h.Svc.VercelDeployments(c.Request.Context(), services.VercelDeploymentQuery{
		State:  c.Query("state"),
		Target: c.Query("target"),
		Branch: c.Query("branch"),
		Limit:  limit,
		Until:  until,
		Fresh:  freshRequested(c),
	})
	if err != nil {
		vercelFail(c, err)
		return
	}
	utils.OK(c, list)
}

// VercelDeployment reads one deployment.
func (h *Handler) VercelDeployment(c *gin.Context) {
	deployment, err := h.Svc.VercelDeployment(c.Request.Context(), c.Param("id"), freshRequested(c))
	if err != nil {
		vercelFail(c, err)
		return
	}
	utils.OK(c, deployment)
}

// VercelBuildLogs streams a deployment's build output, parsed into entries.
func (h *Handler) VercelBuildLogs(c *gin.Context) {
	log, err := h.Svc.VercelBuildLogs(c.Request.Context(), c.Param("id"), freshRequested(c))
	if err != nil {
		vercelFail(c, err)
		return
	}
	utils.OK(c, log)
}

// VercelRuntimeLogs reads runtime logs for the deployment the page names.
func (h *Handler) VercelRuntimeLogs(c *gin.Context) {
	deploymentID := c.Query("deploymentId")
	if deploymentID == "" {
		utils.InvalidInput(c, "Choose a deployment to read its runtime logs")
		return
	}
	logs, err := h.Svc.VercelRuntimeLogs(c.Request.Context(), deploymentID, freshRequested(c))
	if err != nil {
		vercelFail(c, err)
		return
	}
	utils.OK(c, logs)
}

// VercelAnalytics reads Web Analytics for the requested window.
func (h *Handler) VercelAnalytics(c *gin.Context) {
	days, _ := strconv.Atoi(c.DefaultQuery("days", "7"))
	analytics, err := h.Svc.VercelAnalytics(c.Request.Context(), days, freshRequested(c))
	if err != nil {
		vercelFail(c, err)
		return
	}
	utils.OK(c, analytics)
}

// VercelObservability explains the traffic view and its limits.
func (h *Handler) VercelObservability(c *gin.Context) {
	observability, err := h.Svc.VercelObservability(c.Request.Context(), freshRequested(c))
	if err != nil {
		vercelFail(c, err)
		return
	}
	utils.OK(c, observability)
}

// vercelFail answers with the real cause, so a bad token or a missing variable is
// fixable from the message instead of a generic failure.
func vercelFail(c *gin.Context, err error) {
	var rate *services.VercelRateError
	var upstream *services.VercelUpstreamError
	switch {
	case errors.Is(err, services.ErrVercelUnconfigured):
		utils.Fail(
			c,
			http.StatusServiceUnavailable,
			"vercel_unconfigured",
			"Vercel monitoring is not configured. Set VERCEL_API_TOKEN and VERCEL_PROJECT_ID on the API, then redeploy. A personal account needs only those two: leave VERCEL_TEAM_ID empty unless the project belongs to a team.",
		)
	case errors.Is(err, services.ErrVercelToken):
		utils.Fail(
			c,
			http.StatusBadGateway,
			"vercel_token_rejected",
			"Vercel rejected VERCEL_API_TOKEN. Create a new token with access to this project, update the API environment and redeploy.",
		)
	case errors.As(err, &rate):
		c.Header("Retry-After", strconv.Itoa(int(rate.RetryAfter.Seconds())))
		utils.Fail(
			c,
			http.StatusTooManyRequests,
			"vercel_rate_limited",
			"Vercel's rate limit was reached. Wait a moment, then refresh.",
		)
	case errors.As(err, &upstream):
		utils.Fail(
			c,
			http.StatusBadGateway,
			"vercel_upstream",
			"Vercel answered "+strconv.Itoa(upstream.Status)+": "+upstream.Message,
		)
	case errors.Is(err, services.ErrInvalid):
		utils.InvalidInput(c, "That deployment id is not valid")
	default:
		utils.Fail(
			c,
			http.StatusBadGateway,
			"vercel_unreachable",
			"Could not reach the Vercel API. Check the server's network access, then try again.",
		)
	}
}
