package api

import (
	"encoding/json"
	"log"
	"net/http"
	"time"
)

func (s *Server) handleServerTime(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store, max-age=0")
	writeJSON(w, http.StatusOK, map[string]any{
		"serverTime": time.Now().UTC().Format(time.RFC3339Nano),
	})
}

func (s *Server) handleSession(w http.ResponseWriter, r *http.Request) {
	sess, ok, err := s.authenticateOptional(r)
	locale := getLocale(r)
	if err != nil {
		log.Printf("session authentication failed: %v", err)
	}
	if err != nil || !ok || sess == nil {
		writeJSON(w, http.StatusOK, map[string]any{
			"authenticated": false,
			"user":          nil,
			"profile":       nil,
			"locale":        locale,
		})
		return
	}

	dashboardPath := "/student"
	if sess.Role == "instructor" {
		dashboardPath = "/instructor"
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"authenticated": true,
		"user": map[string]any{
			"id":          sess.ID,
			"email":       sess.Email,
			"clerkUserId": sess.ClerkUserID,
		},
		"profile": map[string]any{
			"id":         sess.ID,
			"role":       sess.Role,
			"full_name":  sess.FullName,
			"student_id": sess.StudentID,
			"avatar_url": s.signAvatar(r.Context(), sess.AvatarURL),
			"created_at": sess.CreatedAt,
			"xp":         sess.XP,
		},
		"profileComplete": sess.ProfileComplete(),
		"dashboardPath":   dashboardPath,
		"locale":          locale,
		"serverTime":      time.Now().UTC().Format(time.RFC3339Nano),
	})
}

func (s *Server) handleShell(w http.ResponseWriter, r *http.Request, sess *Session) {
	ctx := r.Context()
	notifications, err := s.queryJSON(ctx, `
		SELECT coalesce(json_agg(t), '[]'::json) FROM (
			SELECT id::text, type, title, body, href, created_at, read_at
			FROM public.notifications
			WHERE user_id = $1::uuid
			ORDER BY created_at DESC
			LIMIT 20
		) t`, sess.ID)
	if err != nil {
		notifications = json.RawMessage("[]")
	}

	pendingInvites := 0
	if sess.Role == "instructor" {
		_ = s.db.Pool.QueryRow(ctx, `
			SELECT count(*)::int FROM public.class_instructor_invites
			WHERE instructor_id = $1::uuid`, sess.ID).Scan(&pendingInvites)
	}

	var activeAttempt any
	if sess.Role == "student" && sess.ProfileComplete() {
		var id, quizID, endsAt, quizTitle string
		err := s.db.Pool.QueryRow(ctx, `
			SELECT a.id::text, a.quiz_id::text, a.ends_at::text, COALESCE(q.title, 'Quiz')
			FROM attempts a
			JOIN quizzes q ON q.id = a.quiz_id
			WHERE a.student_id = $1::uuid
			  AND a.submitted_at IS NULL
			  AND a.ends_at > now()
			ORDER BY a.ends_at ASC
			LIMIT 1`, sess.ID).Scan(&id, &quizID, &endsAt, &quizTitle)
		if err == nil {
			activeAttempt = map[string]any{
				"id":        id,
				"quizId":    quizID,
				"quizTitle": quizTitle,
				"endsAt":    endsAt,
			}
		}
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"notifications":   notifications,
		"complaintUnread": s.unreadComplaintCount(ctx, sess),
		"pendingInvites":  pendingInvites,
		"activeAttempt":   activeAttempt,
		"serverTime":      time.Now().UTC().Format(time.RFC3339Nano),
	})
}
