package utils

import (
	"net/http"

	"github.com/gin-gonic/gin"
)

// Envelope is the single response shape used by every endpoint.
type Envelope struct {
	Success bool        `json:"success"`
	Data    interface{} `json:"data,omitempty"`
	Error   *APIError   `json:"error,omitempty"`
	Meta    *Meta       `json:"meta,omitempty"`
}

type APIError struct {
	Code    string            `json:"code"`
	Message string            `json:"message"`
	Fields  map[string]string `json:"fields,omitempty"`
}

type Meta struct {
	Page       int   `json:"page"`
	PageSize   int   `json:"pageSize"`
	Total      int64 `json:"total"`
	TotalPages int   `json:"totalPages"`
}

func OK(c *gin.Context, data interface{}) {
	c.JSON(http.StatusOK, Envelope{Success: true, Data: data})
}

func Created(c *gin.Context, data interface{}) {
	c.JSON(http.StatusCreated, Envelope{Success: true, Data: data})
}

func NoContent(c *gin.Context) {
	c.Status(http.StatusNoContent)
}

func Fail(c *gin.Context, status int, code, message string) {
	c.AbortWithStatusJSON(status, Envelope{Success: false, Error: &APIError{Code: code, Message: message}})
}

func FailFields(c *gin.Context, status int, code, message string, fields map[string]string) {
	c.AbortWithStatusJSON(status, Envelope{Success: false, Error: &APIError{Code: code, Message: message, Fields: fields}})
}

func Paged(c *gin.Context, data interface{}, page, pageSize int, total int64) {
	totalPages := 0
	if pageSize > 0 {
		totalPages = int((total + int64(pageSize) - 1) / int64(pageSize))
	}
	c.JSON(http.StatusOK, Envelope{
		Success: true,
		Data:    data,
		Meta:    &Meta{Page: page, PageSize: pageSize, Total: total, TotalPages: totalPages},
	})
}

func Unauthorized(c *gin.Context, message string) {
	Fail(c, http.StatusUnauthorized, "unauthorized", message)
}

func Forbidden(c *gin.Context) {
	Fail(c, http.StatusForbidden, "forbidden", "You do not have access to this resource")
}

func InvalidInput(c *gin.Context, message string) {
	Fail(c, http.StatusBadRequest, "invalid_input", message)
}

func NotFound(c *gin.Context, what string) {
	Fail(c, http.StatusNotFound, "not_found", what+" was not found")
}

func Internal(c *gin.Context) {
	Fail(c, http.StatusInternalServerError, "internal_error", "Something went wrong. Please try again.")
}
