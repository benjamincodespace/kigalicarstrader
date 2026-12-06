package handlers

import (
	"errors"
	"log"
	"net/http"

	"github.com/gin-gonic/gin"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"

	"github.com/kigalicarstrader/backend/internal/config"
	"github.com/kigalicarstrader/backend/internal/middleware"
	"github.com/kigalicarstrader/backend/internal/services"
	"github.com/kigalicarstrader/backend/internal/utils"
	"github.com/kigalicarstrader/backend/internal/websocket"
)

type Handler struct {
	Svc *services.Service
	Hub *websocket.Hub
	Cfg *config.Config
}

func New(svc *services.Service, hub *websocket.Hub, cfg *config.Config) *Handler {
	return &Handler{Svc: svc, Hub: hub, Cfg: cfg}
}

func currentUser(c *gin.Context) primitive.ObjectID {
	id, _ := primitive.ObjectIDFromHex(c.GetString(middleware.CtxUserID))
	return id
}

func currentRole(c *gin.Context) string {
	return c.GetString(middleware.CtxRole)
}

func optionalUser(c *gin.Context) primitive.ObjectID {
	raw := c.GetString(middleware.CtxUserID)
	if raw == "" {
		return primitive.NilObjectID
	}
	id, _ := primitive.ObjectIDFromHex(raw)
	return id
}

func pathID(c *gin.Context, name string) (primitive.ObjectID, bool) {
	id, ok := utils.ObjectID(c.Param(name))
	if !ok {
		utils.Fail(c, http.StatusBadRequest, "invalid_id", "Invalid "+name)
		return primitive.NilObjectID, false
	}
	return id, true
}

func pageParams(c *gin.Context) (int, int) {
	return utils.Pagination(c.Query("page"), c.Query("pageSize"), 12, 48)
}

// isDocumentValidation reports whether MongoDB refused the write because the
// document broke the collection's schema validator (code 121).
func isDocumentValidation(err error) bool {
	var command mongo.CommandError
	if errors.As(err, &command) && command.Code == 121 {
		return true
	}
	var write mongo.WriteException
	if errors.As(err, &write) {
		for _, failure := range write.WriteErrors {
			if failure.Code == 121 {
				return true
			}
		}
	}
	return false
}

// fail maps a domain error to the matching HTTP response.
func fail(c *gin.Context, err error) {
	switch {
	case errors.Is(err, services.ErrNotFound):
		utils.NotFound(c, "Resource")
	case errors.Is(err, services.ErrForbidden):
		utils.Forbidden(c)
	case errors.Is(err, services.ErrConflict):
		utils.Fail(c, http.StatusConflict, "conflict", "That record already exists")
	case errors.Is(err, services.ErrInvalid):
		utils.InvalidInput(c, "Please check the details you entered")
	case isDocumentValidation(err):
		// The collection schema refused the document. Either the API stopped
		// validating something it writes, or a schema change was rolled out
		// first; either way the caller sent details that cannot be stored, so it
		// is a 400 with a log line rather than an unexplained 500.
		log.Printf("schema rejected %s %s: %v", c.Request.Method, c.Request.URL.Path, err)
		utils.InvalidInput(c, "Some of those details are not accepted. Please check them and try again.")
	default:
		// A rejected write used to leave no trace: the browser saw only
		// "Something went wrong" and the server logs showed nothing.
		log.Printf("%s %s: %v", c.Request.Method, c.Request.URL.Path, err)
		utils.Internal(c)
	}
}
