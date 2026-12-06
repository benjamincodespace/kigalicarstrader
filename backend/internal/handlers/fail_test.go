package handlers

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"go.mongodb.org/mongo-driver/mongo"

	"github.com/kigalicarstrader/backend/internal/services"
)

// A document the MongoDB schema refuses is a problem with the submitted
// details, so it must answer 400 instead of the bare 500 that made a rejected
// listing look like an upload failure.
func TestFailMapsSchemaRejectionToBadRequest(t *testing.T) {
	gin.SetMode(gin.TestMode)

	cases := []struct {
		name string
		err  error
		want int
	}{
		{
			name: "schema rejection",
			err:  mongo.CommandError{Code: 121, Message: "Document failed validation"},
			want: http.StatusBadRequest,
		},
		{
			name: "schema rejection inside a write exception",
			err: mongo.WriteException{WriteErrors: mongo.WriteErrors{
				{Code: 121, Message: "Document failed validation"},
			}},
			want: http.StatusBadRequest,
		},
		{
			name: "other write failure stays a server error",
			err:  mongo.WriteException{WriteErrors: mongo.WriteErrors{{Code: 11000, Message: "duplicate key"}}},
			want: http.StatusInternalServerError,
		},
		{
			name: "connection failure stays a server error",
			err:  errors.New("connection reset by peer"),
			want: http.StatusInternalServerError,
		},
		{
			name: "not found",
			err:  services.ErrNotFound,
			want: http.StatusNotFound,
		},
		{
			name: "invalid input",
			err:  services.ErrInvalid,
			want: http.StatusBadRequest,
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			recorder := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(recorder)
			c.Request = httptest.NewRequest(http.MethodPost, "/api/v1/vehicles", nil)

			fail(c, tc.err)

			if recorder.Code != tc.want {
				t.Fatalf("status = %d, want %d", recorder.Code, tc.want)
			}
		})
	}
}
