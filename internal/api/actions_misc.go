package api

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"uniphi/internal/storage"
)

func complaintError(w http.ResponseWriter, message string) {
	writeResult(w, map[string]any{"error": message, "complaintId": nil})
}

func complaintSuccess(w http.ResponseWriter, message, complaintID string) {
	value := any(nil)
	if complaintID != "" {
		value = complaintID
	}
	writeResult(w, map[string]any{"success": message, "complaintId": value})
}

func (s *Server) actionComplaintCreate(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	quizID := strings.TrimSpace(data.Get("quizId"))
	attemptIDRaw := strings.TrimSpace(data.Get("attemptId"))
	message := strings.TrimSpace(data.Get("message"))
	acknowledged := data.Bool("trollWarning")
	rawAck := strings.TrimSpace(data.Get("trollWarning"))
	if rawAck != "" {
		acknowledged = rawAck == "on" || rawAck == "true" || rawAck == "1"
	}
	if !isUUID(quizID) {
		complaintError(w, "Choose the quiz you want to complain about.")
		return
	}
	if utf8.RuneCountInString(message) < 10 {
		complaintError(w, "Describe the issue in at least 10 characters.")
		return
	}
	if utf8.RuneCountInString(message) > 2000 {
		complaintError(w, "Keep the complaint under 2,000 characters.")
		return
	}
	if !acknowledged {
		complaintError(w, "Please confirm that you understand the penalty for fake complaints.")
		return
	}
	if sess.Role != "student" {
		complaintError(w, "Only students can submit complaints.")
		return
	}
	ctx := r.Context()
	var attemptID, classID string
	err := s.db.Pool.QueryRow(ctx, `
		SELECT a.id::text, q.class_id::text
		FROM attempts a JOIN quizzes q ON q.id = a.quiz_id
		WHERE a.student_id = $1::uuid AND a.quiz_id = $2::uuid AND a.submitted_at IS NOT NULL
		ORDER BY a.submitted_at DESC LIMIT 1`, sess.ID, quizID).Scan(&attemptID, &classID)
	if isUUID(attemptIDRaw) {
		var specificAttempt, specificClass string
		specificErr := s.db.Pool.QueryRow(ctx, `
			SELECT a.id::text, q.class_id::text
			FROM attempts a JOIN quizzes q ON q.id = a.quiz_id
			WHERE a.id = $1::uuid AND a.student_id = $2::uuid AND a.submitted_at IS NOT NULL
			LIMIT 1`, attemptIDRaw, sess.ID).Scan(&specificAttempt, &specificClass)
		if specificErr == nil {
			attemptID, classID = specificAttempt, specificClass
			err = nil
		}
	}
	if err != nil || attemptID == "" {
		complaintError(w, "You can only complain about a quiz you submitted.")
		return
	}

	var existingID string
	existingErr := s.db.Pool.QueryRow(ctx, `
		SELECT id::text FROM complaints
		WHERE student_id = $1::uuid AND quiz_id = $2::uuid LIMIT 1`, sess.ID, quizID).Scan(&existingID)
	if existingErr == nil {
		writeResult(w, map[string]any{
			"error":       "You already submitted a complaint for this quiz. Only one complaint is allowed per quiz.",
			"complaintId": existingID,
		})
		return
	}

	var complaintID string
	err = s.db.Pool.QueryRow(ctx, `
		INSERT INTO complaints (student_id, quiz_id, class_id, attempt_id, message)
		VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5)
		RETURNING id::text`, sess.ID, quizID, classID, attemptID, message).Scan(&complaintID)
	if err != nil {
		if isUniqueViolation(err) {
			complaintError(w, "You already submitted a complaint for this quiz. Only one complaint is allowed per quiz.")
			return
		}
		complaintError(w, "Unable to submit your complaint. Try again.")
		return
	}
	if _, err := s.db.Pool.Exec(ctx, `
		INSERT INTO complaint_messages (complaint_id, sender_id, sender_role, body)
		VALUES ($1::uuid, $2::uuid, 'student', $3)`, complaintID, sess.ID, message); err != nil {
		_, _ = s.db.Pool.Exec(ctx, `DELETE FROM complaints WHERE id = $1::uuid`, complaintID)
		complaintError(w, "Unable to submit your complaint. Try again.")
		return
	}

	name := strings.TrimSpace(sess.FullName)
	if name == "" {
		name = "A student"
	}
	var quizTitle string
	_ = s.db.Pool.QueryRow(ctx, `SELECT title FROM quizzes WHERE id = $1::uuid LIMIT 1`, quizID).Scan(&quizTitle)
	if quizTitle == "" {
		quizTitle = "a quiz"
	}
	_, _ = s.db.Pool.Exec(ctx, `
		INSERT INTO notifications (user_id, type, title, body, href, source_key)
		SELECT recipients.instructor_id, 'new_complaint', 'New grade complaint',
			$4 || ' submitted a complaint about "' || $5 || '".',
			'/instructor/complaints/' || $1::text,
			'new-complaint:' || $1::text || ':' || recipients.instructor_id::text
		FROM (
			SELECT instructor_id FROM classes WHERE id = $2::uuid
			UNION
			SELECT instructor_id FROM class_instructors WHERE class_id = $2::uuid
		) recipients
		WHERE public.notification_allowed(recipients.instructor_id, 'new_complaint')
		ON CONFLICT (source_key) DO NOTHING`, complaintID, classID, quizID, name, quizTitle)
	complaintSuccess(w, "Your complaint was sent to the instructor.", complaintID)
}

func (s *Server) actionComplaintSend(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	complaintID := strings.TrimSpace(data.Get("complaintId"))
	body := strings.TrimSpace(data.Get("message"))
	if !isUUID(complaintID) {
		complaintError(w, "This complaint could not be found.")
		return
	}
	if utf8.RuneCountInString(body) < 2 {
		complaintError(w, "Write a message before sending.")
		return
	}
	if utf8.RuneCountInString(body) > 2000 {
		complaintError(w, "Keep the message under 2,000 characters.")
		return
	}
	role := sess.Role
	if role != "student" && role != "instructor" {
		complaintError(w, "Your account cannot reply to complaints.")
		return
	}
	ctx := r.Context()
	var studentID, status, quizTitle string
	var classID string
	err := s.db.Pool.QueryRow(ctx, `
		SELECT comp.student_id::text, comp.status, comp.class_id::text, q.title
		FROM complaints comp
		JOIN quizzes q ON q.id = comp.quiz_id
		JOIN classes c ON c.id = comp.class_id
		WHERE comp.id = $1::uuid AND (
			($2 = 'student' AND comp.student_id = $3::uuid)
			OR ($2 = 'instructor' AND (
				c.instructor_id = $3::uuid OR EXISTS (
					SELECT 1 FROM class_instructors ci
					WHERE ci.class_id = c.id AND ci.instructor_id = $3::uuid
				)
			))
		)
		LIMIT 1`, complaintID, role, sess.ID).Scan(&studentID, &status, &classID, &quizTitle)
	if err != nil {
		complaintError(w, "This complaint could not be found.")
		return
	}
	if status == "closed" {
		complaintError(w, "This complaint is closed. Reopen it to send more messages.")
		return
	}
	var messageID string
	if err := s.db.Pool.QueryRow(ctx, `
		INSERT INTO complaint_messages (complaint_id, sender_id, sender_role, body)
		VALUES ($1::uuid, $2::uuid, $3, $4)
		RETURNING id::text`, complaintID, sess.ID, role, body).Scan(&messageID); err != nil {
		complaintError(w, "Could not send your message. Try again.")
		return
	}
	if role == "instructor" {
		_, _ = s.db.Pool.Exec(ctx, `
			UPDATE complaints
			SET instructor_reply = $1, replied_by = $2::uuid, replied_at = now(), updated_at = now()
			WHERE id = $3::uuid`, body, sess.ID, complaintID)
	} else {
		_, _ = s.db.Pool.Exec(ctx, `UPDATE complaints SET updated_at = now() WHERE id = $1::uuid`, complaintID)
	}

	senderName := strings.TrimSpace(sess.FullName)
	if senderName == "" {
		if role == "instructor" {
			senderName = "Your instructor"
		} else {
			senderName = "A student"
		}
	}
	if role == "instructor" {
		_, _ = s.db.Pool.Exec(ctx, `
			INSERT INTO notifications (user_id, type, title, body, href, source_key)
			VALUES ($1::uuid, 'complaint_reply', $2, $3, $4, 'complaint-message:' || $5::text)
			ON CONFLICT (source_key) DO NOTHING`,
			studentID,
			`New reply about "`+quizTitle+`"`,
			senderName+": "+truncateRunes(body, 220),
			"/student/complaints/"+complaintID,
			messageID)
	} else {
		_, _ = s.db.Pool.Exec(ctx, `
			INSERT INTO notifications (user_id, type, title, body, href, source_key)
			SELECT recipients.instructor_id, 'new_complaint', 'New complaint message',
				$4, $5,
				'complaint-message:' || $6::text || ':' || recipients.instructor_id::text
			FROM (
				SELECT instructor_id FROM classes WHERE id = $1::uuid
				UNION
				SELECT instructor_id FROM class_instructors WHERE class_id = $1::uuid
			) recipients
			WHERE public.notification_allowed(recipients.instructor_id, 'new_complaint')
			ON CONFLICT (source_key) DO NOTHING`,
			classID,
			complaintID,
			quizTitle,
			senderName+` wrote about "`+quizTitle+`": `+truncateRunes(body, 200),
			"/instructor/complaints/"+complaintID,
			messageID)
	}
	complaintSuccess(w, "Message sent.", complaintID)
}

func (s *Server) actionComplaintSetStatus(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	complaintID := strings.TrimSpace(data.Get("complaintId"))
	status := "open"
	if strings.TrimSpace(data.Get("status")) == "closed" {
		status = "closed"
	}
	if !isUUID(complaintID) {
		complaintError(w, "This complaint could not be found.")
		return
	}
	if sess.Role != "instructor" {
		complaintError(w, "Only instructors can change the complaint status.")
		return
	}
	ctx := r.Context()
	var one int
	err := s.db.Pool.QueryRow(ctx, `
		SELECT 1 FROM complaints comp
		JOIN classes c ON c.id = comp.class_id
		WHERE comp.id = $1::uuid AND (
			c.instructor_id = $2::uuid OR EXISTS (
				SELECT 1 FROM class_instructors ci
				WHERE ci.class_id = c.id AND ci.instructor_id = $2::uuid
			)
		) LIMIT 1`, complaintID, sess.ID).Scan(&one)
	if err != nil {
		complaintError(w, "This complaint could not be found.")
		return
	}
	if _, err := s.db.Pool.Exec(ctx, `UPDATE complaints SET status = $1, updated_at = now() WHERE id = $2::uuid`, status, complaintID); err != nil {
		complaintError(w, "Could not update this complaint. Try again.")
		return
	}
	if status == "closed" {
		complaintSuccess(w, "Complaint closed.", complaintID)
	} else {
		complaintSuccess(w, "Complaint reopened.", complaintID)
	}
}

func (s *Server) actionComplaintMarkRead(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	complaintID := strings.TrimSpace(data.Get("complaintId"))
	if complaintID == "" {
		complaintID = strings.TrimSpace(data.Get("id"))
	}
	if !isUUID(complaintID) {
		writeResult(w, map[string]any{"error": "This complaint could not be found."})
		return
	}
	role := sess.Role
	if role != "student" && role != "instructor" {
		writeResult(w, map[string]any{"error": "Your account cannot open this complaint."})
		return
	}
	ctx := r.Context()
	var one int
	err := s.db.Pool.QueryRow(ctx, `
		SELECT 1 FROM complaints comp
		JOIN classes c ON c.id = comp.class_id
		WHERE comp.id = $1::uuid AND (
			($2 = 'student' AND comp.student_id = $3::uuid)
			OR ($2 = 'instructor' AND (
				c.instructor_id = $3::uuid OR EXISTS (
					SELECT 1 FROM class_instructors ci
					WHERE ci.class_id = c.id AND ci.instructor_id = $3::uuid
				)
			))
		) LIMIT 1`, complaintID, role, sess.ID).Scan(&one)
	if err != nil {
		writeResult(w, map[string]any{"error": "This complaint could not be found."})
		return
	}
	if _, err := s.db.Pool.Exec(ctx, `
		UPDATE complaint_messages SET read_at = now()
		WHERE complaint_id = $1::uuid AND sender_role <> $2 AND read_at IS NULL`, complaintID, role); err != nil {
		writeResult(w, map[string]any{"error": "Could not update this complaint. Try again."})
		return
	}
	writeResult(w, map[string]any{"error": nil})
}

var leaderboardNamePattern = regexp.MustCompile(`^[\p{L}\p{N} ._'-]+$`)

func validLeaderboardName(name string) string {
	length := utf8.RuneCountInString(name)
	if length < 2 || length > 40 {
		return "Choose a display name between 2 and 40 characters."
	}
	if !leaderboardNamePattern.MatchString(name) {
		return "Use letters, numbers, spaces, dots, dashes, or underscores."
	}
	return ""
}

func (s *Server) actionLeaderboardJoin(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	name := strings.TrimSpace(data.Get("displayName"))
	if message := validLeaderboardName(name); message != "" {
		resultError(w, message)
		return
	}
	_, err := s.db.Pool.Exec(r.Context(), `
		UPDATE public.profiles
		SET leaderboard_opt_in = true,
			leaderboard_name = $1,
			leaderboard_joined_at = COALESCE(leaderboard_joined_at, now())
		WHERE id = $2::uuid`, name, sess.ID)
	if err != nil {
		resultError(w, "Could not join the leaderboard. Try again.")
		return
	}
	resultSuccess(w, "You joined the leaderboard as "+name+".")
}

func (s *Server) actionLeaderboardUpdateName(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	name := strings.TrimSpace(data.Get("displayName"))
	if message := validLeaderboardName(name); message != "" {
		resultError(w, message)
		return
	}
	if _, err := s.db.Pool.Exec(r.Context(), `
		UPDATE public.profiles SET leaderboard_name = $1
		WHERE id = $2::uuid AND leaderboard_opt_in = true`, name, sess.ID); err != nil {
		resultError(w, "Could not update your display name. Try again.")
		return
	}
	resultSuccess(w, "Display name updated.")
}

func (s *Server) actionLeaderboardLeave(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	if _, err := s.db.Pool.Exec(r.Context(), `
		UPDATE public.profiles
		SET leaderboard_opt_in = false, leaderboard_name = NULL, leaderboard_joined_at = NULL
		WHERE id = $1::uuid`, sess.ID); err != nil {
		resultError(w, "Could not leave the leaderboard. Try again.")
		return
	}
	resultSuccess(w, "You left the leaderboard. Your Phi is kept.")
}

func (s *Server) actionNotificationsMarkRead(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	ids := data.GetAll("notificationIds")
	if len(ids) > 50 {
		writeResult(w, map[string]any{"error": "The selected notifications could not be updated."})
		return
	}
	for _, id := range ids {
		if !isUUID(id) {
			writeResult(w, map[string]any{"error": "The selected notifications could not be updated."})
			return
		}
	}
	if len(ids) == 0 {
		writeResult(w, map[string]any{"error": nil})
		return
	}
	if _, err := s.db.Pool.Exec(r.Context(), `
		UPDATE public.notifications SET read_at = now()
		WHERE user_id = $1::uuid AND id = ANY($2::uuid[]) AND read_at IS NULL`, sess.ID, uuidArray(ids)); err != nil {
		writeResult(w, map[string]any{"error": "Could not update your notifications. Try again."})
		return
	}
	writeResult(w, map[string]any{"error": nil})
}

func (s *Server) actionNotificationsMarkAllRead(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	if _, err := s.db.Pool.Exec(r.Context(), `
		UPDATE public.notifications SET read_at = now()
		WHERE user_id = $1::uuid AND read_at IS NULL`, sess.ID); err != nil {
		writeResult(w, map[string]any{"error": "Could not update your notifications. Try again."})
		return
	}
	writeResult(w, map[string]any{"error": nil})
}

func (s *Server) actionNotificationsUpdatePreferences(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	_, err := s.db.Pool.Exec(r.Context(), `
		INSERT INTO public.notification_preferences (
			user_id, quiz_published, quiz_reminder, quiz_submitted,
			grade_released, class_joined, browser_push, new_complaint, updated_at
		) VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, now())
		ON CONFLICT (user_id) DO UPDATE SET
			quiz_published = excluded.quiz_published,
			quiz_reminder = excluded.quiz_reminder,
			quiz_submitted = excluded.quiz_submitted,
			grade_released = excluded.grade_released,
			class_joined = excluded.class_joined,
			browser_push = excluded.browser_push,
			new_complaint = excluded.new_complaint,
			updated_at = now()`,
		sess.ID,
		data.Bool("quizPublished"), data.Bool("quizReminder"), data.Bool("quizSubmitted"),
		data.Bool("gradeReleased"), data.Bool("classJoined"), data.Bool("browserPush"), data.Bool("newComplaint"))
	if err != nil {
		resultError(w, "Could not save your preferences. Try again.")
		return
	}
	resultSuccess(w, "Notification preferences saved.")
}

func (s *Server) actionAccountDelete(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	confirmation := strings.TrimSpace(data.Get("confirmation"))
	if confirmation != "DELETE" {
		writeResult(w, map[string]any{"error": "Type DELETE to confirm account deletion."})
		return
	}
	ctx := r.Context()
	if sess.Role == "instructor" {
		var owned int
		if err := s.db.Pool.QueryRow(ctx, `SELECT count(*)::int FROM public.classes WHERE instructor_id = $1::uuid`, sess.ID).Scan(&owned); err != nil {
			writeResult(w, map[string]any{"error": "Could not delete your account. Refresh the page and try again, or contact support if this continues."})
			return
		}
		if owned > 0 {
			writeResult(w, map[string]any{"error": "You own classes. Transfer ownership or delete your classes before you delete your account."})
			return
		}
	}
	if sess.AvatarURL != "" {
		_ = s.storage.Delete(ctx, storage.BucketProfileImages, sess.AvatarURL)
	}
	if _, err := s.db.Pool.Exec(ctx, `DELETE FROM public.profiles WHERE id = $1::uuid`, sess.ID); err != nil {
		writeResult(w, map[string]any{"error": "Could not delete your account. Refresh the page and try again, or contact support if this continues."})
		return
	}
	if sess.ClerkUserID != "" {
		_ = s.auth.DeleteUser(ctx, sess.ClerkUserID)
	}
	writeResult(w, map[string]any{"redirect": "/login?deleted=1"})
}

var emailChangeSecretFallback = "uniphi-email-change"

func (s *Server) otpSecret() string {
	secret := strings.TrimSpace(s.cfg.EmailChangeOTPSecret)
	if secret != "" {
		return secret
	}
	secret = strings.TrimSpace(s.cfg.ClerkSecretKey)
	if secret != "" {
		return secret
	}
	return emailChangeSecretFallback
}

func (s *Server) hashOTP(otp string) string {
	sum := sha256.Sum256([]byte(otp + ":" + s.otpSecret()))
	return hex.EncodeToString(sum[:])
}

func (s *Server) sendBrevoEmail(ctx context.Context, to, otp string) string {
	apiKey := strings.TrimSpace(s.cfg.BrevoAPIKey)
	senderEmail := strings.TrimSpace(s.cfg.BrevoSenderEmail)
	if apiKey == "" || senderEmail == "" {
		return "Email sending is not configured. Set BREVO_API_KEY and BREVO_SENDER_EMAIL."
	}
	payload := map[string]any{
		"sender": map[string]string{"name": s.cfg.BrevoSenderName, "email": senderEmail},
		"to":     []map[string]string{{"email": to}},
		"subject": "Your Uniphi email change code",
		"htmlContent": "<p>Your verification code is <strong>" + otp + "</strong>.</p>" +
			"<p>It expires in 10 minutes. If you did not request this change, ignore this email.</p>",
	}
	encoded, _ := json.Marshal(payload)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.brevo.com/v3/smtp/email", bytes.NewReader(encoded))
	if err != nil {
		return "Could not send the verification email."
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("api-key", apiKey)
	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return "Could not send the verification email."
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		var result struct {
			Message string `json:"message"`
			Error   struct {
				Message string `json:"message"`
			} `json:"error"`
		}
		if json.Unmarshal(body, &result) == nil {
			if result.Message != "" {
				return result.Message
			}
			if result.Error.Message != "" {
				return result.Error.Message
			}
		}
		return "Could not send the verification email."
	}
	return ""
}

func (s *Server) actionEmailChangeRequest(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	email := strings.ToLower(strings.TrimSpace(data.Get("newEmail")))
	if !emailPattern.MatchString(email) {
		resultError(w, "Enter a valid email address.")
		return
	}
	if strings.EqualFold(email, sess.Email) {
		resultError(w, "This is already your email address.")
		return
	}
	ctx := r.Context()
	_, _ = s.db.Pool.Exec(ctx, `DELETE FROM public.email_change_requests WHERE user_id = $1::uuid`, sess.ID)
	otp := randomOTP()
	expiresAt := time.Now().UTC().Add(10 * time.Minute)
	if _, err := s.db.Pool.Exec(ctx, `
		INSERT INTO public.email_change_requests (user_id, new_email, otp_hash, expires_at)
		VALUES ($1::uuid, $2, $3, $4)`, sess.ID, email, s.hashOTP(otp), expiresAt); err != nil {
		resultError(w, "Could not start the email change. Try again.")
		return
	}
	if message := s.sendBrevoEmail(ctx, email, otp); message != "" {
		_, _ = s.db.Pool.Exec(ctx, `DELETE FROM public.email_change_requests WHERE user_id = $1::uuid`, sess.ID)
		resultError(w, message)
		return
	}
	resultSuccess(w, "Verification code sent to your new email.")
}

func (s *Server) actionEmailChangeVerify(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	code := strings.TrimSpace(data.Get("otp"))
	if len(code) < 4 || len(code) > 8 {
		resultError(w, "Enter the verification code you received.")
		return
	}
	for _, char := range code {
		if char < '0' || char > '9' {
			resultError(w, "Enter the verification code you received.")
			return
		}
	}
	ctx := r.Context()
	var requestID, newEmail, otpHash string
	var expiresAt time.Time
	var attempts int
	err := s.db.Pool.QueryRow(ctx, `
		SELECT id::text, new_email, otp_hash, expires_at, attempts
		FROM public.email_change_requests
		WHERE user_id = $1::uuid
		ORDER BY created_at DESC LIMIT 1`, sess.ID).Scan(&requestID, &newEmail, &otpHash, &expiresAt, &attempts)
	if errors.Is(err, pgx.ErrNoRows) {
		resultError(w, "No pending email change request. Request a new code.")
		return
	}
	if err != nil {
		resultError(w, "Could not verify the code. Try again.")
		return
	}
	if !expiresAt.After(time.Now()) {
		_, _ = s.db.Pool.Exec(ctx, `DELETE FROM public.email_change_requests WHERE id = $1::uuid`, requestID)
		resultError(w, "The code has expired. Request a new one.")
		return
	}
	if attempts >= 5 {
		_, _ = s.db.Pool.Exec(ctx, `DELETE FROM public.email_change_requests WHERE id = $1::uuid`, requestID)
		resultError(w, "Too many attempts. Request a new code.")
		return
	}
	_, _ = s.db.Pool.Exec(ctx, `UPDATE public.email_change_requests SET attempts = attempts + 1 WHERE id = $1::uuid`, requestID)
	if s.hashOTP(code) != otpHash {
		resultError(w, "The code is incorrect. Try again.")
		return
	}
	if err := s.auth.UpdatePrimaryEmail(ctx, sess.ClerkUserID, newEmail); err != nil {
		resultError(w, "Could not update your email address. Try again in a moment.")
		return
	}
	_, _ = s.db.Pool.Exec(ctx, `UPDATE public.profiles SET email = $1 WHERE id = $2::uuid`, newEmail, sess.ID)
	_, _ = s.db.Pool.Exec(ctx, `DELETE FROM public.email_change_requests WHERE user_id = $1::uuid`, sess.ID)
	resultSuccess(w, "Your email has been updated. Use your new email the next time you sign in.")
}

func (s *Server) actionProfileUploadImage(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	file, err := data.File("avatar")
	if err != nil {
		writeResult(w, map[string]any{"error": "Could not read the image. Try again.", "avatarPath": nil})
		return
	}
	if file == nil || len(file.Data) == 0 {
		writeResult(w, map[string]any{"error": "Select an image file.", "avatarPath": nil})
		return
	}
	contentType := strings.ToLower(strings.TrimSpace(strings.Split(file.ContentType, ";")[0]))
	if _, ok := imageExtensions[contentType]; !ok {
		writeResult(w, map[string]any{"error": "Use a JPG, PNG, or WebP image.", "avatarPath": nil})
		return
	}
	if len(file.Data) > 3*1024*1024 {
		writeResult(w, map[string]any{"error": "Profile images must be 3 MB or smaller.", "avatarPath": nil})
		return
	}
	path := generateFilePath(sess.ID, file)
	if err := s.storage.Upload(r.Context(), storage.BucketProfileImages, path, file.Data, contentType); err != nil {
		writeResult(w, map[string]any{"error": "Could not upload image: " + err.Error(), "avatarPath": nil})
		return
	}
	if _, err := s.db.Pool.Exec(r.Context(), `UPDATE profiles SET avatar_url = $1 WHERE id = $2::uuid`, path, sess.ID); err != nil {
		writeResult(w, map[string]any{"error": "Could not update your profile image. Try again.", "avatarPath": nil})
		return
	}
	writeResult(w, map[string]any{"avatarPath": path})
}

var profileImageFilenamePattern = regexp.MustCompile(`^[0-9a-fA-F-]{36}\.[a-z0-9]+$`)

func (s *Server) actionProfileDeleteImage(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	pathToDelete := strings.TrimSpace(data.Get("avatarPath"))
	if pathToDelete == "" {
		pathToDelete = sess.AvatarURL
	}
	if pathToDelete == "" {
		writeResult(w, map[string]any{"error": "No profile image to remove.", "avatarPath": nil})
		return
	}
	parts := strings.Split(pathToDelete, "/")
	if len(parts) != 2 || parts[0] != sess.ID || !profileImageFilenamePattern.MatchString(parts[1]) {
		writeResult(w, map[string]any{"error": "Invalid profile image path.", "avatarPath": nil})
		return
	}
	if err := s.storage.Delete(r.Context(), storage.BucketProfileImages, pathToDelete); err != nil {
		writeResult(w, map[string]any{"error": "Could not delete image: " + err.Error(), "avatarPath": nil})
		return
	}
	if pathToDelete == sess.AvatarURL {
		_, _ = s.db.Pool.Exec(r.Context(), `UPDATE profiles SET avatar_url = NULL WHERE id = $1::uuid`, sess.ID)
	}
	writeResult(w, map[string]any{"avatarPath": nil})
}

func (s *Server) actionProfileUpdate(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	fullName := strings.TrimSpace(data.Get("fullName"))
	studentID := strings.TrimSpace(data.Get("studentId"))
	avatarPath := strings.TrimSpace(data.Get("avatarPath"))
	if fullName == "" {
		writeResult(w, map[string]any{"error": "Full name is required.", "avatarPath": nil})
		return
	}
	if sess.Role == "student" && studentID == "" {
		writeResult(w, map[string]any{"error": "Student ID is required.", "avatarPath": nil})
		return
	}
	var err error
	if sess.Role == "student" {
		_, err = s.db.Pool.Exec(r.Context(), `
			UPDATE profiles SET full_name = $1, student_id = $2, avatar_url = $3
			WHERE id = $4::uuid`, fullName, studentID, nullableString(avatarPath), sess.ID)
	} else {
		_, err = s.db.Pool.Exec(r.Context(), `
			UPDATE profiles SET full_name = $1, avatar_url = $2
			WHERE id = $3::uuid`, fullName, nullableString(avatarPath), sess.ID)
	}
	if err != nil {
		if isUniqueViolation(err) || strings.Contains(strings.ToLower(dbMessage(err)), "duplicate") {
			writeResult(w, map[string]any{"error": "This student ID is already taken.", "avatarPath": nil})
			return
		}
		writeResult(w, map[string]any{"error": "Could not update profile: " + dbMessage(err), "avatarPath": nil})
		return
	}
	writeResult(w, map[string]any{"avatarPath": nullableString(avatarPath)})
}

func (s *Server) actionLocale(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	_ = fmt.Sprintf
	resultSuccess(w, "Language updated.")
}

var _ = context.Background
