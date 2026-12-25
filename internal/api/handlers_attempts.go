package api

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

func (s *Server) handleStartQuiz(w http.ResponseWriter, r *http.Request, sess *Session) {
	quizID := r.PathValue("quizId")
	if !isUUID(quizID) {
		writeError(w, http.StatusBadRequest, "Invalid quiz ID.")
		return
	}
	if allowed, retry := s.rate.allow("start:"+sess.ID, 20, time.Minute); !allowed {
		w.Header().Set("Retry-After", strconv.Itoa(retry))
		writeError(w, http.StatusTooManyRequests, "Too many attempts. Try again in a moment.")
		return
	}
	ctx := r.Context()

	var exists int
	err := s.db.Pool.QueryRow(ctx, `
		SELECT 1 FROM quizzes q
		WHERE q.id = $1::uuid AND (
			coalesce(q.audience, 'class') = 'class'
			OR EXISTS (SELECT 1 FROM quiz_students qs WHERE qs.quiz_id = q.id AND qs.student_id = $2::uuid)
		) LIMIT 1`, quizID, sess.ID).Scan(&exists)
	if err != nil {
		writeError(w, http.StatusForbidden, "not_selected")
		return
	}

	var attemptID, startedAt, endsAt, submittedAt string
	var created bool
	err = s.db.WithUser(ctx, sess.ID, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `
			SELECT attempt_id::text, started_at::text, ends_at::text, created, COALESCE(submitted_at::text, '')
			FROM public.start_quiz_attempt($1::uuid)`, quizID,
		).Scan(&attemptID, &startedAt, &endsAt, &created, &submittedAt)
	})
	if err != nil {
		message := dbMessage(err)
		statuses := []struct {
			key    string
			status int
		}{
			{"authentication_required", 401}, {"student_only", 403}, {"profile_incomplete", 403},
			{"not_enrolled", 403}, {"quiz_unavailable", 404}, {"quiz_not_started", 425},
			{"join_window_closed", 410}, {"active_attempt_exists", 409}, {"not_selected", 403},
		}
		for _, item := range statuses {
			if strings.Contains(message, item.key) {
				writeError(w, item.status, item.key)
				return
			}
		}
		writeError(w, http.StatusInternalServerError, "Could not start this quiz.")
		return
	}

	var submitted any
	if submittedAt != "" {
		submitted = submittedAt
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"attemptId":   attemptID,
		"startedAt":   startedAt,
		"endsAt":      endsAt,
		"resumed":     !created,
		"submittedAt": submitted,
	})
}

func (s *Server) handleAttemptData(w http.ResponseWriter, r *http.Request, sess *Session) {
	quizID := r.PathValue("quizId")
	if !isUUID(quizID) {
		writeError(w, http.StatusBadRequest, "Invalid quiz ID.")
		return
	}
	data, err := s.queryUserJSON(r.Context(), sess.ID, `SELECT public.get_student_quiz_attempt_data($1::uuid)`, quizID)
	if err != nil {
		message := dbMessage(err)
		if strings.Contains(message, "authentication_required") {
			writeError(w, http.StatusUnauthorized, "authentication_required")
			return
		}
		if strings.Contains(message, "student_only") {
			writeError(w, http.StatusForbidden, "student_only")
			return
		}
		writeError(w, http.StatusInternalServerError, "Could not load this quiz.")
		return
	}
	writeRawJSON(w, http.StatusOK, data)
}

func (s *Server) handleQuizStats(w http.ResponseWriter, r *http.Request, sess *Session) {
	quizID := r.PathValue("quizId")
	if !isUUID(quizID) {
		writeError(w, http.StatusBadRequest, "Invalid quiz ID.")
		return
	}
	var data []byte
	err := s.db.WithUser(r.Context(), sess.ID, func(tx pgx.Tx) error {
		return tx.QueryRow(r.Context(), `SELECT public.get_instructor_quiz_analytics($1::uuid)`, quizID).Scan(&data)
	})
	if err != nil {
		message := dbMessage(err)
		if messageHas(message, "cannot view", "42501") {
			writeError(w, http.StatusForbidden, "You cannot view this quiz.")
			return
		}
		writeError(w, http.StatusInternalServerError, "Could not load live statistics.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"analytics":  json.RawMessage(data),
		"serverTime": time.Now().UTC().Format(time.RFC3339Nano),
	})
}

func (s *Server) handleAttemptDeadline(w http.ResponseWriter, r *http.Request, sess *Session) {
	attemptID := r.PathValue("attemptId")
	if !isUUID(attemptID) {
		writeError(w, http.StatusBadRequest, "Invalid attempt ID.")
		return
	}
	var endsAt, submittedAt, serverTime string
	err := s.db.Pool.QueryRow(r.Context(), `
		SELECT ends_at::text, COALESCE(submitted_at::text, ''), clock_timestamp()::text
		FROM attempts
		WHERE id = $1::uuid AND student_id = $2::uuid
		LIMIT 1`, attemptID, sess.ID).Scan(&endsAt, &submittedAt, &serverTime)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "This attempt could not be found.")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not check the attempt deadline.")
		return
	}
	var submitted any
	if submittedAt != "" {
		submitted = submittedAt
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"endsAt":      endsAt,
		"submittedAt": submitted,
		"serverTime":  serverTime,
	})
}

func (s *Server) handleSaveAnswer(w http.ResponseWriter, r *http.Request, sess *Session) {
	attemptID := r.PathValue("attemptId")
	if !isUUID(attemptID) {
		writeError(w, http.StatusBadRequest, "Invalid attempt ID.")
		return
	}
	if allowed, retry := s.rate.allow("answer:"+sess.ID, 240, time.Minute); !allowed {
		w.Header().Set("Retry-After", strconv.Itoa(retry))
		writeError(w, http.StatusTooManyRequests, "Too many saves. Try again in a moment.")
		return
	}
	data, err := parseRequest(r)
	if err != nil {
		writeError(w, http.StatusBadRequest, "Invalid answer request.")
		return
	}
	questionID := data.Get("questionId")
	optionID := data.Get("optionId")
	if !isUUID(questionID) || !isUUID(optionID) {
		writeError(w, http.StatusBadRequest, "Invalid answer selection.")
		return
	}
	var responseTime any
	if value, ok := data.Float("responseTimeMs"); ok && value >= 0 && value <= 2147483647 && float64(int(value)) == value {
		responseTime = int(value)
	}

	err = s.db.WithUser(r.Context(), sess.ID, func(tx pgx.Tx) error {
		_, err := tx.Exec(r.Context(), `SELECT public.save_quiz_answer($1::uuid, $2::uuid, $3::uuid, $4::integer)`,
			attemptID, questionID, optionID, responseTime)
		return err
	})
	if err != nil {
		message := dbMessage(err)
		switch {
		case strings.Contains(message, "authentication_required"):
			writeError(w, http.StatusUnauthorized, "authentication_required")
		case strings.Contains(message, "student_only"):
			writeError(w, http.StatusForbidden, "student_only")
		case strings.Contains(message, "answer_unavailable"):
			writeError(w, http.StatusConflict, "This attempt is no longer accepting answers.")
		case strings.Contains(message, "invalid_response_time"):
			writeError(w, http.StatusBadRequest, "Invalid answer timing.")
		case messageHas(message, "42501", "23503", "23505"):
			writeError(w, http.StatusForbidden, "This answer cannot be saved for the current attempt.")
		default:
			writeError(w, http.StatusInternalServerError, "Could not save your answer.")
		}
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"saved": true})
}

var allowedEventTypes = map[string]bool{
	"tab_hidden": true, "tab_visible": true, "window_blur": true, "window_focus": true,
	"fullscreen_exit": true, "page_hide": true, "online": true, "offline": true,
	"copy_attempt": true, "paste_attempt": true, "cut_attempt": true, "context_menu": true,
	"shortcut_attempt": true, "answer_selected": true,
}

func (s *Server) handleAttemptEvents(w http.ResponseWriter, r *http.Request, sess *Session) {
	attemptID := r.PathValue("attemptId")
	if !isUUID(attemptID) {
		writeError(w, http.StatusBadRequest, "Invalid attempt ID.")
		return
	}
	body, err := io.ReadAll(io.LimitReader(r.Body, 48*1024+1))
	if err != nil || len(body) > 48*1024 {
		writeError(w, http.StatusRequestEntityTooLarge, "Event batch is too large.")
		return
	}
	var payload struct {
		Type    string            `json:"type"`
		Details json.RawMessage   `json:"details"`
		Events  []json.RawMessage `json:"events"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		writeError(w, http.StatusBadRequest, "Invalid event payload.")
		return
	}
	rawEvents := payload.Events
	if len(rawEvents) == 0 {
		rawEvents = []json.RawMessage{body}
	}
	if len(rawEvents) == 0 || len(rawEvents) > 20 {
		writeError(w, http.StatusBadRequest, "Invalid event batch size.")
		return
	}
	normalized := make([]map[string]any, 0, len(rawEvents))
	for _, raw := range rawEvents {
		var item struct {
			Type    string          `json:"type"`
			Details json.RawMessage `json:"details"`
		}
		if err := json.Unmarshal(raw, &item); err != nil || !allowedEventTypes[item.Type] {
			writeError(w, http.StatusBadRequest, "Unsupported event type.")
			return
		}
		details := map[string]any{}
		if len(item.Details) > 0 && string(item.Details) != "null" {
			if err := json.Unmarshal(item.Details, &details); err != nil {
				writeError(w, http.StatusBadRequest, "Invalid event details.")
				return
			}
			encoded, _ := json.Marshal(details)
			if len(encoded) > 2048 {
				writeError(w, http.StatusBadRequest, "Invalid event details.")
				return
			}
		}
		normalized = append(normalized, map[string]any{"type": item.Type, "details": details})
	}
	eventsJSON, _ := json.Marshal(normalized)

	err = s.db.WithUser(r.Context(), sess.ID, func(tx pgx.Tx) error {
		_, err := tx.Exec(r.Context(), `SELECT public.record_attempt_events($1::uuid, $2::jsonb)`, attemptID, string(eventsJSON))
		return err
	})
	if err != nil {
		message := dbMessage(err)
		switch {
		case strings.Contains(message, "student_only"):
			writeError(w, http.StatusForbidden, "Only students can record quiz activity.")
		case strings.Contains(message, "invalid_event_"):
			writeError(w, http.StatusBadRequest, "Invalid event payload.")
		case strings.Contains(message, "42501"):
			writeError(w, http.StatusConflict, "This attempt is no longer accepting activity events.")
		default:
			writeError(w, http.StatusInternalServerError, "Could not record quiz activity.")
		}
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleSubmitAttempt(w http.ResponseWriter, r *http.Request, sess *Session) {
	attemptID := r.PathValue("attemptId")
	if !isUUID(attemptID) {
		writeError(w, http.StatusBadRequest, "Invalid attempt ID.")
		return
	}
	var resultAttempt, submittedAt string
	var score float64
	err := s.db.WithUser(r.Context(), sess.ID, func(tx pgx.Tx) error {
		return tx.QueryRow(r.Context(), `
			SELECT attempt_id::text, submitted_at::text, score::float
			FROM public.submit_quiz_attempt($1::uuid)`, attemptID,
		).Scan(&resultAttempt, &submittedAt, &score)
	})
	if err != nil {
		message := dbMessage(err)
		switch {
		case strings.Contains(message, "authentication_required"):
			writeError(w, http.StatusUnauthorized, "authentication_required")
		case strings.Contains(message, "student_only"):
			writeError(w, http.StatusForbidden, "student_only")
		case strings.Contains(message, "attempt_unavailable"):
			writeError(w, http.StatusNotFound, "This attempt could not be found.")
		default:
			writeError(w, http.StatusInternalServerError, "Could not submit this quiz.")
		}
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"attemptId":   resultAttempt,
		"submittedAt": submittedAt,
	})
}

func formatFloat(value *float64) string {
	if value == nil {
		return ""
	}
	return strconv.FormatFloat(*value, 'f', -1, 64)
}

func formatTime(value *time.Time) string {
	if value == nil {
		return ""
	}
	return value.UTC().Format("2006-01-02T15:04:05.000Z")
}

func (s *Server) handleQuizLogsExport(w http.ResponseWriter, r *http.Request, sess *Session) {
	quizID := r.PathValue("quizId")
	if !isUUID(quizID) {
		writeError(w, http.StatusBadRequest, "Invalid quiz ID.")
		return
	}
	if sess.Role != "instructor" {
		writeError(w, http.StatusForbidden, "Only instructors can download logs.")
		return
	}
	ctx := r.Context()
	allowed, err := s.canManageQuiz(ctx, quizID, sess.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not export activity logs.")
		return
	}
	if !allowed {
		writeError(w, http.StatusForbidden, "You cannot download logs for this quiz.")
		return
	}
	var quizTitle string
	if err := s.db.Pool.QueryRow(ctx, `SELECT title FROM quizzes WHERE id = $1::uuid LIMIT 1`, quizID).Scan(&quizTitle); err != nil {
		writeError(w, http.StatusNotFound, "This quiz could not be found.")
		return
	}
	rows, err := s.db.Pool.Query(ctx, `
		SELECT COALESCE(p.full_name, 'Student'), COALESCE(p.student_id, ''),
		       e.created_at, e.type, e.details::text, a.id::text
		FROM events e
		JOIN attempts a ON a.id = e.attempt_id
		JOIN profiles p ON p.id = a.student_id
		WHERE a.quiz_id = $1::uuid
		ORDER BY p.full_name ASC NULLS LAST, e.created_at ASC, e.id ASC`, quizID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not export activity logs.")
		return
	}
	defer rows.Close()
	header := []string{"Student name", "Student ID", "Time (UTC)", "Activity", "Details", "Severity", "Attempt ID"}
	output := [][]string{}
	for rows.Next() {
		var name, studentID, eventType, details, attemptID string
		var createdAt time.Time
		if err := rows.Scan(&name, &studentID, &createdAt, &eventType, &details, &attemptID); err != nil {
			writeError(w, http.StatusInternalServerError, "Could not export activity logs.")
			return
		}
		title, description, severity := describeAttemptEvent(eventType, json.RawMessage(details))
		severityLabel := "Normal"
		if severity == "alert" {
			severityLabel = "High attention"
		} else if severity == "notice" {
			severityLabel = "Review"
		}
		output = append(output, []string{
			name, studentID, createdAt.UTC().Format("2006-01-02T15:04:05.000Z"),
			title, description, severityLabel, attemptID,
		})
	}
	safeName := sanitizeFilename(quizTitle, 40)
	writeCSV(w, safeName+"-activity-logs.csv", header, output)
}

func (s *Server) handleQuizExport(w http.ResponseWriter, r *http.Request, sess *Session) {
	quizID := r.PathValue("quizId")
	if !isUUID(quizID) {
		writeError(w, http.StatusBadRequest, "Invalid quiz ID.")
		return
	}
	if sess.Role != "instructor" {
		writeError(w, http.StatusForbidden, "Only instructors can export quiz results.")
		return
	}
	ctx := r.Context()
	allowed, err := s.canManageQuiz(ctx, quizID, sess.ID)
	if err != nil || !allowed {
		writeError(w, http.StatusForbidden, "You cannot export quiz results.")
		return
	}

	var quizTitle string
	var totalPoints float64
	if err := s.db.Pool.QueryRow(ctx, `
		SELECT q.title, COALESCE((SELECT sum(qu.points) FROM questions qu WHERE qu.quiz_id = q.id AND qu.cancelled_at IS NULL), 0)::float
		FROM quizzes q WHERE q.id = $1::uuid LIMIT 1`, quizID).Scan(&quizTitle, &totalPoints); err != nil {
		writeError(w, http.StatusNotFound, "This quiz could not be found.")
		return
	}

	type attemptRow struct {
		id          string
		studentName string
		studentID   string
		startedAt   time.Time
		submittedAt *time.Time
		score       *float64
		extra       int
	}
	rows, err := s.db.Pool.Query(ctx, `
		SELECT a.id::text, COALESCE(p.full_name, 'Student'), COALESCE(p.student_id, ''),
		       a.started_at, a.submitted_at, a.score::float, COALESCE(a.extra_minutes, 0)
		FROM attempts a
		JOIN profiles p ON p.id = a.student_id
		WHERE a.quiz_id = $1::uuid
		ORDER BY a.started_at DESC`, quizID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not export quiz results.")
		return
	}
	attempts := []attemptRow{}
	for rows.Next() {
		var item attemptRow
		if err := rows.Scan(&item.id, &item.studentName, &item.studentID, &item.startedAt, &item.submittedAt, &item.score, &item.extra); err != nil {
			rows.Close()
			writeError(w, http.StatusInternalServerError, "Could not export quiz results.")
			return
		}
		attempts = append(attempts, item)
	}
	rows.Close()

	includeLogs := r.URL.Query().Get("logs") == "1"
	type eventRow struct {
		eventType string
		details   string
		createdAt time.Time
	}
	eventsByAttempt := map[string][]eventRow{}
	if includeLogs {
		eventRows, err := s.db.Pool.Query(ctx, `
			SELECT e.attempt_id::text, e.type, e.details::text, e.created_at
			FROM events e
			JOIN attempts a ON a.id = e.attempt_id
			WHERE a.quiz_id = $1::uuid
			ORDER BY e.attempt_id, e.created_at ASC, e.id ASC`, quizID)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "Could not export quiz results.")
			return
		}
		for eventRows.Next() {
			var attemptID, eventType, details string
			var createdAt time.Time
			if err := eventRows.Scan(&attemptID, &eventType, &details, &createdAt); err != nil {
				eventRows.Close()
				writeError(w, http.StatusInternalServerError, "Could not export quiz results.")
				return
			}
			eventsByAttempt[attemptID] = append(eventsByAttempt[attemptID], eventRow{eventType, details, createdAt})
		}
		eventRows.Close()
	}

	header := []string{"Student name", "Student ID", "Status", "Started at", "Submitted at", "Student score", "Quiz total points", "Extra minutes"}
	if includeLogs {
		header = append(header, "Activity events", "Warnings", "Activity summary")
	}
	output := make([][]string, 0, len(attempts))
	totalPointsValue := formatCSVFloat(totalPoints)
	for _, attempt := range attempts {
		status := "In progress"
		if attempt.submittedAt != nil {
			status = "Submitted"
		}
		row := []string{
			attempt.studentName,
			attempt.studentID,
			status,
			formatTime(&attempt.startedAt),
			formatTime(attempt.submittedAt),
			formatFloat(attempt.score),
			totalPointsValue,
			strconv.Itoa(attempt.extra),
		}
		if includeLogs {
			events := eventsByAttempt[attempt.id]
			warnings := 0
			summaryParts := make([]string, 0, 15)
			for _, event := range events {
				title, _, severity := describeAttemptEvent(event.eventType, json.RawMessage(event.details))
				if severity == "alert" {
					warnings++
				}
				summaryParts = append(summaryParts, event.createdAt.UTC().Format("15:04:05")+" "+title)
			}
			if len(summaryParts) > 15 {
				summaryParts = summaryParts[len(summaryParts)-15:]
			}
			row = append(row, strconv.Itoa(len(events)), strconv.Itoa(warnings), strings.Join(summaryParts, " | "))
		}
		output = append(output, row)
	}
	writeCSV(w, "quiz-results.csv", header, output)
}

func floatPtr(value float64) *float64 {
	return &value
}

func formatCSVFloat(value float64) string {
	return strconv.FormatFloat(value, 'f', -1, 64)
}

func sanitizeFilename(title string, limit int) string {
	var builder strings.Builder
	lastDash := false
	for _, r := range strings.ToLower(title) {
		isAlnum := (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9')
		if isAlnum {
			builder.WriteRune(r)
			lastDash = false
		} else if !lastDash {
			builder.WriteByte('-')
			lastDash = true
		}
	}
	result := strings.Trim(builder.String(), "-")
	if len(result) > limit {
		result = strings.Trim(result[:limit], "-")
	}
	if result == "" {
		return "quiz"
	}
	return result
}

func (s *Server) handleComplaintsExport(w http.ResponseWriter, r *http.Request, sess *Session) {
	quizID := r.PathValue("quizId")
	if !isUUID(quizID) {
		writeError(w, http.StatusBadRequest, "Invalid quiz ID.")
		return
	}
	if sess.Role != "instructor" {
		writeError(w, http.StatusForbidden, "Only instructors can export complaints.")
		return
	}
	ctx := r.Context()
	allowed, err := s.canManageQuiz(ctx, quizID, sess.ID)
	if err != nil || !allowed {
		writeError(w, http.StatusForbidden, "You cannot export quiz complaints.")
		return
	}
	var quizTitle string
	if err := s.db.Pool.QueryRow(ctx, `SELECT title FROM quizzes WHERE id = $1::uuid LIMIT 1`, quizID).Scan(&quizTitle); err != nil {
		writeError(w, http.StatusNotFound, "This quiz could not be found.")
		return
	}
	rows, err := s.db.Pool.Query(ctx, `
		SELECT comp.id::text, comp.status, comp.created_at, comp.updated_at, comp.message,
		       COALESCE(p.full_name, 'Student'), COALESCE(p.student_id, ''), COALESCE(p.email, ''),
		       COALESCE((
		         SELECT jsonb_agg(jsonb_build_object(
		           'sender_role', m.sender_role, 'body', m.body,
		           'created_at', m.created_at, 'sender_name', mp.full_name
		         ) ORDER BY m.created_at ASC, m.id ASC)
		         FROM complaint_messages m
		         LEFT JOIN profiles mp ON mp.id = m.sender_id
		         WHERE m.complaint_id = comp.id
		       ), '[]'::jsonb)::text
		FROM complaints comp
		LEFT JOIN profiles p ON p.id = comp.student_id
		WHERE comp.quiz_id = $1::uuid
		ORDER BY comp.created_at ASC`, quizID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not export quiz complaints.")
		return
	}
	defer rows.Close()
	header := []string{"Complaint ID", "Status", "Student name", "Student ID", "Student email", "Opened at", "Last updated", "Message count", "Conversation", "Initial message"}
	output := [][]string{}
	for rows.Next() {
		var id, status, message, studentName, studentID, studentEmail, messagesJSON string
		var createdAt, updatedAt time.Time
		if err := rows.Scan(&id, &status, &createdAt, &updatedAt, &message, &studentName, &studentID, &studentEmail, &messagesJSON); err != nil {
			writeError(w, http.StatusInternalServerError, "Could not export quiz complaints.")
			return
		}
		var messages []struct {
			SenderRole string    `json:"sender_role"`
			Body       string    `json:"body"`
			CreatedAt  time.Time `json:"created_at"`
			SenderName *string   `json:"sender_name"`
		}
		_ = json.Unmarshal([]byte(messagesJSON), &messages)
		conversationParts := make([]string, 0, len(messages))
		for _, item := range messages {
			who := "Student"
			if item.SenderRole == "instructor" {
				who = "Instructor"
			}
			if item.SenderName != nil && strings.TrimSpace(*item.SenderName) != "" {
				who = strings.TrimSpace(*item.SenderName)
			}
			conversationParts = append(conversationParts, "["+item.CreatedAt.UTC().Format("2006-01-02T15:04:05.000Z")+"] "+who+": "+item.Body)
		}
		conversation := strings.Join(conversationParts, "\n")
		if conversation == "" {
			conversation = message
		}
		statusLabel := "Open"
		if status == "closed" {
			statusLabel = "Closed"
		}
		output = append(output, []string{
			id, statusLabel, studentName, studentID, studentEmail,
			createdAt.UTC().Format("2006-01-02T15:04:05.000Z"),
			updatedAt.UTC().Format("2006-01-02T15:04:05.000Z"),
			strconv.Itoa(len(messages)), conversation, message,
		})
	}
	writeCSV(w, sanitizeFilename(quizTitle, 60)+"-complaints.csv", header, output)
}
