package auth

import (
	"bytes"
	"context"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"

	"uniphi/internal/config"
)

// Identity is the Clerk user data needed to sync an app profile.
type Identity struct {
	ClerkUserID string
	Email       string
	Name        string
	Role        string
}

type claims struct {
	Email    string `json:"email"`
	FullName string `json:"full_name"`
	Name     string `json:"name"`
	Role     string `json:"role"`
	jwt.RegisteredClaims
}

type jwk struct {
	Kty string `json:"kty"`
	Kid string `json:"kid"`
	Alg string `json:"alg"`
	Use string `json:"use"`
	N   string `json:"n"`
	E   string `json:"e"`
}

type jwkSet struct {
	Keys []jwk `json:"keys"`
}

type cachedIdentity struct {
	identity Identity
	expires  time.Time
}

// Service verifies Clerk session tokens and talks to the Clerk Backend API.
type Service struct {
	cfg        *config.Config
	httpClient *http.Client

	mu          sync.RWMutex
	keys        map[string]*rsa.PublicKey
	keysFetched time.Time

	idMu    sync.Mutex
	idCache map[string]cachedIdentity
}

// New creates a Clerk service from config.
func New(cfg *config.Config) *Service {
	return &Service{
		cfg:        cfg,
		httpClient: &http.Client{Timeout: 8 * time.Second},
		keys:       map[string]*rsa.PublicKey{},
		idCache:    map[string]cachedIdentity{},
	}
}

// Verify validates a Clerk session JWT and returns the user's identity.
func (s *Service) Verify(ctx context.Context, tokenString string) (*Identity, error) {
	claims := &claims{}
	parser := jwt.NewParser(
		jwt.WithValidMethods([]string{"RS256"}),
		jwt.WithLeeway(30*time.Second),
	)
	token, err := parser.ParseWithClaims(tokenString, claims, func(token *jwt.Token) (any, error) {
		kid, _ := token.Header["kid"].(string)
		if kid == "" {
			return nil, fmt.Errorf("token has no key id")
		}
		key, err := s.key(ctx, kid)
		if err != nil {
			return nil, err
		}
		return key, nil
	})
	if err != nil || !token.Valid {
		return nil, fmt.Errorf("invalid session token")
	}
	if claims.Subject == "" {
		return nil, fmt.Errorf("token has no subject")
	}
	if s.cfg.ClerkIssuer != "" && claims.Issuer != "" && claims.Issuer != s.cfg.ClerkIssuer {
		return nil, fmt.Errorf("token issuer mismatch")
	}

	identity := Identity{
		ClerkUserID: claims.Subject,
		Email:       strings.ToLower(strings.TrimSpace(claims.Email)),
		Name:        strings.TrimSpace(firstNonEmpty(claims.FullName, claims.Name)),
		Role:        normalizeRole(claims.Role),
	}

	if identity.Email == "" || identity.Role == "" || identity.Name == "" {
		if cached := s.cachedIdentity(identity.ClerkUserID); cached != nil {
			if identity.Email == "" {
				identity.Email = cached.Email
			}
			if identity.Name == "" {
				identity.Name = cached.Name
			}
			if identity.Role == "" {
				identity.Role = cached.Role
			}
		} else if s.cfg.ClerkSecretKey != "" {
			fetched, err := s.FetchIdentity(ctx, identity.ClerkUserID)
			if err == nil {
				if identity.Email == "" {
					identity.Email = fetched.Email
				}
				if identity.Name == "" {
					identity.Name = fetched.Name
				}
				if identity.Role == "" {
					identity.Role = fetched.Role
				}
				s.storeIdentity(identity.ClerkUserID, *fetched)
			}
		}
	}
	if identity.Role == "" {
		identity.Role = "student"
	}
	return &identity, nil
}

// FetchIdentity reads email, name, and signup role from the Clerk Backend API.
func (s *Service) FetchIdentity(ctx context.Context, clerkUserID string) (*Identity, error) {
	if s.cfg.ClerkSecretKey == "" {
		return nil, fmt.Errorf("clerk secret key is not configured")
	}
	var user struct {
		FirstName             string `json:"first_name"`
		LastName              string `json:"last_name"`
		PrimaryEmailAddressID string `json:"primary_email_address_id"`
		EmailAddresses        []struct {
			ID           string `json:"id"`
			EmailAddress string `json:"email_address"`
		} `json:"email_addresses"`
		UnsafeMetadata map[string]any `json:"unsafe_metadata"`
	}
	if err := s.clerkRequest(ctx, http.MethodGet, "/users/"+clerkUserID, nil, &user); err != nil {
		return nil, err
	}
	email := ""
	for _, address := range user.EmailAddresses {
		if address.ID == user.PrimaryEmailAddressID {
			email = address.EmailAddress
			break
		}
	}
	if email == "" && len(user.EmailAddresses) > 0 {
		email = user.EmailAddresses[0].EmailAddress
	}
	role := ""
	if raw, ok := user.UnsafeMetadata["role"].(string); ok {
		role = normalizeRole(raw)
	}
	return &Identity{
		ClerkUserID: clerkUserID,
		Email:       strings.ToLower(strings.TrimSpace(email)),
		Name:        strings.TrimSpace(strings.TrimSpace(user.FirstName + " " + user.LastName)),
		Role:        role,
	}, nil
}

// DeleteUser removes the Clerk account.
func (s *Service) DeleteUser(ctx context.Context, clerkUserID string) error {
	if s.cfg.ClerkSecretKey == "" {
		return fmt.Errorf("clerk secret key is not configured")
	}
	return s.clerkRequest(ctx, http.MethodDelete, "/users/"+clerkUserID, nil, nil)
}

// UpdatePrimaryEmail replaces the Clerk email addresses with one verified address.
func (s *Service) UpdatePrimaryEmail(ctx context.Context, clerkUserID, newEmail string) error {
	if s.cfg.ClerkSecretKey == "" {
		return fmt.Errorf("clerk secret key is not configured")
	}
	var created struct {
		ID string `json:"id"`
	}
	if err := s.clerkRequest(ctx, http.MethodPost, "/email_addresses", map[string]any{
		"user_id":       clerkUserID,
		"email_address": newEmail,
		"primary":       true,
		"verified":      true,
	}, &created); err != nil {
		return err
	}
	var user struct {
		EmailAddresses []struct {
			ID string `json:"id"`
		} `json:"email_addresses"`
	}
	if err := s.clerkRequest(ctx, http.MethodGet, "/users/"+clerkUserID, nil, &user); err != nil {
		return err
	}
	for _, address := range user.EmailAddresses {
		if address.ID != created.ID {
			if err := s.clerkRequest(ctx, http.MethodDelete, "/email_addresses/"+address.ID, nil, nil); err != nil {
				return err
			}
		}
	}
	return s.clerkRequest(ctx, http.MethodPatch, "/users/"+clerkUserID, map[string]any{
		"primary_email_address_id": created.ID,
	}, nil)
}

func (s *Service) clerkRequest(ctx context.Context, method, path string, body any, out any) error {
	var reader io.Reader
	if body != nil {
		encoded, err := json.Marshal(body)
		if err != nil {
			return err
		}
		reader = bytes.NewReader(encoded)
	}
	req, err := http.NewRequestWithContext(ctx, method, s.cfg.ClerkAPIURL+path, reader)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+s.cfg.ClerkSecretKey)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := s.httpClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	payload, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("clerk api returned %d: %s", resp.StatusCode, strings.TrimSpace(string(payload)))
	}
	if out != nil && len(payload) > 0 {
		if err := json.Unmarshal(payload, out); err != nil {
			return err
		}
	}
	return nil
}

func (s *Service) key(ctx context.Context, kid string) (*rsa.PublicKey, error) {
	s.mu.RLock()
	key, ok := s.keys[kid]
	fetched := s.keysFetched
	s.mu.RUnlock()
	if ok {
		return key, nil
	}
	if time.Since(fetched) < 30*time.Second {
		return nil, fmt.Errorf("unknown signing key")
	}
	if err := s.refreshKeys(ctx); err != nil {
		return nil, err
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	if key, ok := s.keys[kid]; ok {
		return key, nil
	}
	return nil, fmt.Errorf("unknown signing key")
}

func (s *Service) refreshKeys(ctx context.Context) error {
	if s.cfg.ClerkJWKSURL == "" {
		return fmt.Errorf("clerk jwks url is not configured")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, s.cfg.ClerkJWKSURL, nil)
	if err != nil {
		return err
	}
	resp, err := s.httpClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("clerk jwks returned %d", resp.StatusCode)
	}
	var set jwkSet
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&set); err != nil {
		return err
	}
	next := map[string]*rsa.PublicKey{}
	for _, item := range set.Keys {
		if item.Kty != "RSA" || item.Kid == "" {
			continue
		}
		nBytes, err := base64.RawURLEncoding.DecodeString(item.N)
		if err != nil {
			continue
		}
		eBytes, err := base64.RawURLEncoding.DecodeString(item.E)
		if err != nil {
			continue
		}
		exponent := 0
		for _, b := range eBytes {
			exponent = exponent<<8 | int(b)
		}
		if exponent == 0 {
			continue
		}
		next[item.Kid] = &rsa.PublicKey{N: new(big.Int).SetBytes(nBytes), E: exponent}
	}
	if len(next) == 0 {
		return fmt.Errorf("clerk jwks had no usable keys")
	}
	s.mu.Lock()
	s.keys = next
	s.keysFetched = time.Now()
	s.mu.Unlock()
	return nil
}

func (s *Service) cachedIdentity(clerkUserID string) *Identity {
	s.idMu.Lock()
	defer s.idMu.Unlock()
	entry, ok := s.idCache[clerkUserID]
	if !ok || entry.expires.Before(time.Now()) {
		return nil
	}
	identity := entry.identity
	return &identity
}

func (s *Service) storeIdentity(clerkUserID string, identity Identity) {
	s.idMu.Lock()
	defer s.idMu.Unlock()
	if len(s.idCache) > 4000 {
		now := time.Now()
		for key, entry := range s.idCache {
			if entry.expires.Before(now) {
				delete(s.idCache, key)
			}
		}
		if len(s.idCache) > 4000 {
			s.idCache = map[string]cachedIdentity{}
		}
	}
	s.idCache[clerkUserID] = cachedIdentity{identity: identity, expires: time.Now().Add(30 * time.Second)}
}

func normalizeRole(value string) string {
	switch strings.ToLower(strings.TrimSpace(value)) {
	case "instructor":
		return "instructor"
	case "student":
		return "student"
	default:
		return ""
	}
}

func firstNonEmpty(values ...string) string {
	for _, value := range values {
		if strings.TrimSpace(value) != "" {
			return value
		}
	}
	return ""
}
