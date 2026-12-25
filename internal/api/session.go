package api

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"

	"uniphi/internal/auth"
)

// Session is the signed-in app profile.
type Session struct {
	ID          string  `json:"id"`
	ClerkUserID string  `json:"clerkUserId"`
	Email       string  `json:"email"`
	Role        string  `json:"role"`
	FullName    string  `json:"fullName"`
	StudentID   string  `json:"studentId"`
	AvatarURL   string  `json:"avatarUrl"`
	CreatedAt   string  `json:"createdAt"`
	XP          float64 `json:"xp"`
}

func (s *Session) ProfileComplete() bool {
	if strings.TrimSpace(s.FullName) == "" {
		return false
	}
	return s.Role == "instructor" || strings.TrimSpace(s.StudentID) != ""
}

const sessionColumns = `id::text, COALESCE(email, ''), role, COALESCE(full_name, ''),
	COALESCE(student_id, ''), COALESCE(avatar_url, ''), created_at::text, COALESCE(xp, 0)::float, COALESCE(clerk_user_id, '')`

func scanSession(row pgx.Row) (*Session, error) {
	var sess Session
	if err := row.Scan(
		&sess.ID,
		&sess.Email,
		&sess.Role,
		&sess.FullName,
		&sess.StudentID,
		&sess.AvatarURL,
		&sess.CreatedAt,
		&sess.XP,
		&sess.ClerkUserID,
	); err != nil {
		return nil, err
	}
	return &sess, nil
}

// authenticate resolves the app profile for the request's Bearer token.
func (s *Server) authenticate(r *http.Request) (*Session, error) {
	ctx := r.Context()
	if s.cfg.DevAuth {
		clerkID := strings.TrimSpace(r.Header.Get("X-Dev-User-Id"))
		if clerkID == "" {
			return nil, errors.New("missing dev user id")
		}
		identity := &auth.Identity{
			ClerkUserID: clerkID,
			Email:       strings.ToLower(strings.TrimSpace(r.Header.Get("X-Dev-Email"))),
			Name:        strings.TrimSpace(r.Header.Get("X-Dev-Name")),
			Role:        strings.ToLower(strings.TrimSpace(r.Header.Get("X-Dev-Role"))),
		}
		if identity.Email == "" {
			identity.Email = clerkID + "@local.test"
		}
		if identity.Role != "instructor" {
			identity.Role = "student"
		}
		return s.resolveSession(ctx, identity)
	}

	header := r.Header.Get("Authorization")
	if !strings.HasPrefix(header, "Bearer ") {
		return nil, errors.New("missing token")
	}
	token := strings.TrimSpace(strings.TrimPrefix(header, "Bearer "))
	if token == "" {
		return nil, errors.New("missing token")
	}
	identity, err := s.auth.Verify(ctx, token)
	if err != nil {
		return nil, err
	}
	return s.resolveSession(ctx, identity)
}

func (s *Server) authenticateOptional(r *http.Request) (*Session, bool, error) {
	header := r.Header.Get("Authorization")
	if !s.cfg.DevAuth && !strings.HasPrefix(header, "Bearer ") {
		return nil, false, nil
	}
	if s.cfg.DevAuth && strings.TrimSpace(r.Header.Get("X-Dev-User-Id")) == "" && !strings.HasPrefix(header, "Bearer ") {
		return nil, false, nil
	}
	sess, err := s.authenticate(r)
	if err != nil {
		return nil, false, err
	}
	return sess, true, nil
}

// resolveSession finds or creates the profile linked to a Clerk user.
func (s *Server) resolveSession(ctx context.Context, identity *auth.Identity) (*Session, error) {
	query := `SELECT ` + sessionColumns + ` FROM public.profiles WHERE clerk_user_id = $1 LIMIT 1`
	sess, err := scanSession(s.db.Pool.QueryRow(ctx, query, identity.ClerkUserID))
	if err == nil {
		if identity.Email != "" && !strings.EqualFold(sess.Email, identity.Email) {
			_, _ = s.db.Pool.Exec(ctx, `UPDATE public.profiles SET email = $1 WHERE clerk_user_id = $2`, identity.Email, identity.ClerkUserID)
			sess.Email = identity.Email
		}
		return sess, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}

	if identity.Email != "" {
		claim := `UPDATE public.profiles
			SET clerk_user_id = $1, email = COALESCE(NULLIF($2, ''), email)
			WHERE lower(email) = lower($2) AND clerk_user_id IS NULL
			RETURNING ` + sessionColumns
		sess, err = scanSession(s.db.Pool.QueryRow(ctx, claim, identity.ClerkUserID, identity.Email))
		if err == nil {
			return sess, nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return nil, err
		}
	}

	role := identity.Role
	if role != "instructor" {
		role = "student"
	}
	insert := `INSERT INTO public.profiles (id, clerk_user_id, email, role)
		VALUES (gen_random_uuid(), $1, NULLIF($2, ''), $3)
		ON CONFLICT (clerk_user_id) DO UPDATE
			SET email = COALESCE(excluded.email, public.profiles.email)
		RETURNING ` + sessionColumns
	sess, err = scanSession(s.db.Pool.QueryRow(ctx, insert, identity.ClerkUserID, identity.Email, role))
	if err != nil {
		return nil, err
	}
	return sess, nil
}

func (s *Server) getUserRole(ctx context.Context, userID string) (string, error) {
	var role string
	err := s.db.Pool.QueryRow(ctx, `SELECT role FROM public.profiles WHERE id = $1::uuid LIMIT 1`, userID).Scan(&role)
	return role, err
}

func (s *Server) signAvatar(ctx context.Context, path string) string {
	if strings.TrimSpace(path) == "" {
		return ""
	}
	url, err := s.storage.SignedURL(ctx, "profile-images", path, time.Hour)
	if err != nil {
		return ""
	}
	return url
}

func (s *Server) signQuestionImages(ctx context.Context, paths []string) map[string]string {
	result := map[string]string{}
	for _, path := range paths {
		path = strings.TrimSpace(path)
		if path == "" {
			continue
		}
		if _, done := result[path]; done {
			continue
		}
		url, err := s.storage.SignedURL(ctx, "question-images", path, time.Hour)
		if err == nil {
			result[path] = url
		}
	}
	return result
}

// protected wraps a handler that needs a signed-in user.
func (s *Server) protected(fn func(http.ResponseWriter, *http.Request, *Session)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		sess, err := s.authenticate(r)
		if err != nil {
			writeError(w, http.StatusUnauthorized, "Authentication required.")
			return
		}
		fn(w, r, sess)
	}
}

func getLocale(r *http.Request) string {
	if cookie, err := r.Cookie("uniphi_locale"); err == nil && cookie.Value == "ar" {
		return "ar"
	}
	return "en"
}

func (s *Server) queryJSON(ctx context.Context, query string, args ...any) (json.RawMessage, error) {
	var data []byte
	if err := s.db.Pool.QueryRow(ctx, query, args...).Scan(&data); err != nil {
		return nil, err
	}
	if len(data) == 0 {
		return json.RawMessage("null"), nil
	}
	return json.RawMessage(data), nil
}

func (s *Server) queryUserJSON(ctx context.Context, userID, query string, args ...any) (json.RawMessage, error) {
	var data []byte
	err := s.db.WithUser(ctx, userID, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, query, args...).Scan(&data)
	})
	if err != nil {
		return nil, err
	}
	if len(data) == 0 {
		return json.RawMessage("null"), nil
	}
	return json.RawMessage(data), nil
}

// rateLimiter is a small in-memory fixed-window limiter.
type rateLimiter struct {
	mu      sync.Mutex
	buckets map[string]rateBucket
}

type rateBucket struct {
	count   int
	resetAt time.Time
}

func newRateLimiter() *rateLimiter {
	return &rateLimiter{buckets: map[string]rateBucket{}}
}

func (rl *rateLimiter) allow(key string, limit int, window time.Duration) (bool, int) {
	now := time.Now()
	rl.mu.Lock()
	defer rl.mu.Unlock()
	bucket, ok := rl.buckets[key]
	if !ok || bucket.resetAt.Before(now) {
		if len(rl.buckets) > 10000 {
			for bucketKey, item := range rl.buckets {
				if item.resetAt.Before(now) {
					delete(rl.buckets, bucketKey)
				}
			}
			if len(rl.buckets) > 10000 {
				rl.buckets = map[string]rateBucket{}
			}
		}
		rl.buckets[key] = rateBucket{count: 1, resetAt: now.Add(window)}
		return true, 0
	}
	bucket.count++
	rl.buckets[key] = bucket
	if bucket.count > limit {
		retry := int(time.Until(bucket.resetAt).Seconds())
		if retry < 1 {
			retry = 1
		}
		return false, retry
	}
	return true, 0
}
