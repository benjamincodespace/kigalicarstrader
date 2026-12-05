package services

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"strings"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"

	"github.com/kigalicarstrader/backend/internal/models"
	"github.com/kigalicarstrader/backend/internal/repositories"
	"github.com/kigalicarstrader/backend/internal/utils"
)

type Session struct {
	User  models.PublicUser `json:"user"`
	Token string            `json:"token"`
}

func (s *Service) SignUp(ctx context.Context, name, phone, password string) (*Session, error) {
	name = strings.TrimSpace(name)
	if len([]rune(name)) < 2 {
		return nil, ErrInvalid
	}
	normalized := utils.NormalizePhone(phone)
	if normalized == "" {
		return nil, ErrInvalid
	}
	if len(password) < 8 {
		return nil, ErrInvalid
	}

	hash, err := utils.HashPassword(password)
	if err != nil {
		return nil, err
	}

	u := &models.User{
		Name:         name,
		Phone:        normalized,
		PasswordHash: hash,
		Role:         models.RoleUser,
		Language:     "en",
		Currency:     "RWF",
	}
	if err := s.Store.CreateUser(ctx, u); err != nil {
		if repositories.IsDuplicateKey(err) {
			return nil, ErrConflict
		}
		return nil, err
	}

	token, err := utils.SignToken(s.Cfg.JWTSecret, u.ID.Hex(), u.Role, utils.ScopeSession, s.Cfg.JWTTTL)
	if err != nil {
		return nil, err
	}
	public := u.ToPublic(true)
	return &Session{User: public, Token: token}, nil
}

// CreateAccount is the only path that creates accounts now: an administrator
// adds sellers or other admins from the admin console.
func (s *Service) CreateAccount(ctx context.Context, name, phone, password, role string) (*models.User, error) {
	name = strings.TrimSpace(name)
	if len([]rune(name)) < 2 || len([]rune(name)) > 80 {
		return nil, ErrInvalid
	}
	normalized := utils.NormalizePhone(phone)
	if normalized == "" {
		return nil, ErrInvalid
	}
	if len(password) < 8 || len(password) > 100 {
		return nil, ErrInvalid
	}
	if role == "" {
		role = models.RoleUser
	}
	if role != models.RoleUser && role != models.RoleAdmin {
		return nil, ErrInvalid
	}

	hash, err := utils.HashPassword(password)
	if err != nil {
		return nil, err
	}

	u := &models.User{
		Name:         name,
		Phone:        normalized,
		PasswordHash: hash,
		Role:         role,
		Language:     "en",
		Currency:     "RWF",
	}
	if err := s.Store.CreateUser(ctx, u); err != nil {
		if repositories.IsDuplicateKey(err) {
			return nil, ErrConflict
		}
		return nil, err
	}
	return u, nil
}

// RegisterAdmin is the only public account-creation path. It requires the
// ADMIN_SUPER_KEY held in the API environment, so a visitor cannot create an
// administrator account on their own.
func (s *Service) RegisterAdmin(ctx context.Context, name, phone, password, superKey string) (*Session, error) {
	if s.Cfg.AdminSuperKey == "" {
		return nil, ErrDisabled
	}
	if subtle.ConstantTimeCompare([]byte(strings.TrimSpace(superKey)), []byte(s.Cfg.AdminSuperKey)) != 1 {
		return nil, ErrSuperKey
	}

	u, err := s.CreateAccount(ctx, name, phone, password, models.RoleAdmin)
	if err != nil {
		return nil, err
	}
	token, err := utils.SignToken(s.Cfg.JWTSecret, u.ID.Hex(), u.Role, utils.ScopeSession, s.Cfg.JWTTTL)
	if err != nil {
		return nil, err
	}
	return &Session{User: u.ToPublic(true), Token: token}, nil
}

func (s *Service) LogIn(ctx context.Context, phone, password string) (*Session, error) {
	normalized := utils.NormalizePhone(phone)
	if normalized == "" {
		return nil, ErrInvalid
	}
	u, err := s.Store.UserByPhone(ctx, normalized)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return nil, ErrInvalid
		}
		return nil, err
	}
	if !utils.CheckPassword(u.PasswordHash, password) {
		return nil, ErrInvalid
	}
	// The marketplace is run by the admin team: visitor accounts cannot hold a
	// session, so only administrators may sign in.
	if u.Role != models.RoleAdmin {
		return nil, ErrForbidden
	}
	token, err := utils.SignToken(s.Cfg.JWTSecret, u.ID.Hex(), u.Role, utils.ScopeSession, s.Cfg.JWTTTL)
	if err != nil {
		return nil, err
	}
	public := u.ToPublic(true)
	return &Session{User: public, Token: token}, nil
}

// WSTicket issues a single-purpose, short-lived token for the WebSocket handshake.
func (s *Service) WSTicket(ctx context.Context, userID primitive.ObjectID) (string, time.Time, error) {
	u, err := s.Store.UserByID(ctx, userID)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return "", time.Time{}, ErrNotFound
		}
		return "", time.Time{}, err
	}
	token, err := utils.SignToken(s.Cfg.JWTSecret, u.ID.Hex(), u.Role, utils.ScopeWS, s.Cfg.WSTicketTTL)
	if err != nil {
		return "", time.Time{}, err
	}
	return token, time.Now().Add(s.Cfg.WSTicketTTL), nil
}

func (s *Service) Me(ctx context.Context, userID primitive.ObjectID) (*models.User, error) {
	u, err := s.Store.UserByID(ctx, userID)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return nil, ErrNotFound
		}
		return nil, err
	}
	return u, nil
}

type ProfileUpdate struct {
	Name      *string `json:"name"`
	Email     *string `json:"email"`
	Bio       *string `json:"bio"`
	Location  *string `json:"location"`
	Language  *string `json:"language"`
	Currency  *string `json:"currency"`
	AvatarURL *string `json:"avatarUrl"`
	AvatarID  *string `json:"avatarPublicId"`
}

func (s *Service) UpdateProfile(ctx context.Context, userID primitive.ObjectID, in ProfileUpdate) (*models.User, error) {
	update := bson.M{}
	if in.Name != nil {
		name := strings.TrimSpace(*in.Name)
		if len([]rune(name)) < 2 || len([]rune(name)) > 80 {
			return nil, ErrInvalid
		}
		update["name"] = name
	}
	if in.Email != nil {
		email := strings.TrimSpace(*in.Email)
		if email != "" && !strings.Contains(email, "@") {
			return nil, ErrInvalid
		}
		update["email"] = email
	}
	if in.Bio != nil {
		if len(*in.Bio) > 500 {
			return nil, ErrInvalid
		}
		update["bio"] = strings.TrimSpace(*in.Bio)
	}
	if in.Location != nil {
		update["location"] = strings.TrimSpace(*in.Location)
	}
	if in.Language != nil {
		update["language"] = *in.Language
	}
	if in.Currency != nil {
		update["currency"] = *in.Currency
	}
	// Replacing a photo leaves the old object in storage; remember it now so the
	// previous avatar can be deleted once the new one is saved.
	previousAvatar := ""
	if in.AvatarURL != nil && in.AvatarID != nil {
		if current, err := s.Store.UserByID(ctx, userID); err == nil {
			previousAvatar = current.AvatarPublicID
		}
		update["avatarUrl"] = *in.AvatarURL
		update["avatarPublicId"] = *in.AvatarID
	}
	if len(update) == 0 {
		return nil, ErrInvalid
	}
	updated, err := s.Store.UpdateUser(ctx, userID, update)
	if err != nil {
		return nil, err
	}
	if previousAvatar != "" && previousAvatar != updated.AvatarPublicID {
		s.enqueueUploadDelete(previousAvatar, "previous avatar of "+userID.Hex())
	}
	return updated, nil
}

// RequestPasswordReset stores a hashed, expiring token. Email delivery is not
// wired to a provider; in development the token is returned so the flow can be
// exercised, and production only returns the generic acknowledgement.
func (s *Service) RequestPasswordReset(ctx context.Context, phone string) (string, error) {
	token, err := utils.RandomToken()
	if err != nil {
		return "", err
	}
	normalized := utils.NormalizePhone(phone)
	if normalized == "" {
		return "", nil
	}
	u, err := s.Store.UserByPhone(ctx, normalized)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return "", nil
		}
		return "", err
	}
	hash := sha256.Sum256([]byte(token))
	if err := s.Store.SetPasswordReset(ctx, u.ID, hex.EncodeToString(hash[:]), time.Now().UTC().Add(30*time.Minute)); err != nil {
		return "", err
	}
	// The token is handed back only for local development, and only when the dev
	// flag is switched on. Production never returns it: anyone who knows an
	// admin's phone could otherwise reset that admin's password.
	if s.Cfg.IsProduction() || !s.Cfg.AllowResetToken {
		return "", nil
	}
	return token, nil
}

func (s *Service) ResetPassword(ctx context.Context, token, newPassword string) error {
	if len(newPassword) < 8 {
		return ErrInvalid
	}
	hash := sha256.Sum256([]byte(token))
	u, err := s.Store.UserByResetHash(ctx, hex.EncodeToString(hash[:]))
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return ErrInvalid
		}
		return err
	}
	passwordHash, err := utils.HashPassword(newPassword)
	if err != nil {
		return err
	}
	_, err = s.Store.UpdateUser(ctx, u.ID, bson.M{
		"passwordHash":   passwordHash,
		"resetTokenHash": "",
		"resetExpires":   time.Time{},
	})
	if err == nil {
		s.notify(ctx, u.ID, models.Notification{
			Type:  "security",
			Title: "Your password was changed",
			Body:  "If this wasn't you, contact support immediately.",
		})
	}
	return err
}
