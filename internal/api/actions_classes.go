package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/jackc/pgx/v5"
)

func (s *Server) classOwnerError(ctx context.Context, sess *Session, classID string, allowCoInstructor bool) string {
	if !isUUID(classID) {
		return "Select a valid class."
	}
	if sess.Role != "instructor" {
		return "Only instructors can change class settings."
	}
	query := `SELECT 1 FROM classes WHERE id = $1::uuid AND instructor_id = $2::uuid LIMIT 1`
	notFoundMessage := "Only the class owner can change these settings."
	if allowCoInstructor {
		query = `SELECT 1 FROM classes c
			WHERE c.id = $1::uuid AND (
				c.instructor_id = $2::uuid OR EXISTS (
					SELECT 1 FROM class_instructors ci
					WHERE ci.class_id = c.id AND ci.instructor_id = $2::uuid
				)
			) LIMIT 1`
		notFoundMessage = "Only class instructors can change these settings."
	}
	var one int
	err := s.db.Pool.QueryRow(ctx, query, classID, sess.ID).Scan(&one)
	if errors.Is(err, pgx.ErrNoRows) {
		return notFoundMessage
	}
	if err != nil {
		return "Could not check your class access."
	}
	return ""
}

func (s *Server) classInstructorError(message string) string {
	switch {
	case strings.Contains(message, "class_owner_only"):
		return "Only the class owner can manage instructors or transfer ownership."
	case strings.Contains(message, "instructor_email_not_found"):
		return "No instructor account was found with that email address."
	case strings.Contains(message, "already_class_instructor"):
		return "That instructor already has access to this class."
	case strings.Contains(message, "instructor_already_invited"):
		return "That instructor already has a pending invite for this class."
	case strings.Contains(message, "class_invite_not_found"):
		return "This invitation is no longer available."
	case strings.Contains(message, "cannot_remove_class_owner"):
		return "The class owner cannot be removed. Transfer ownership first."
	case strings.Contains(message, "transfer_target_not_class_admin"):
		return "Choose an instructor who is already an admin of this class."
	case strings.Contains(message, "class_instructor_not_found"):
		return "That instructor no longer has access to this class."
	default:
		return message
	}
}

func (s *Server) actionClassCreate(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	name := strings.TrimSpace(data.Get("name"))
	if name == "" {
		resultError(w, "Enter a class name.")
		return
	}
	if sess.Role != "instructor" {
		resultError(w, "This account is not marked as an instructor. Ask the project admin to correct its profile role.")
		return
	}
	for attempt := 0; attempt < 5; attempt++ {
		var classID string
		err := s.db.Pool.QueryRow(r.Context(), `
			INSERT INTO classes (name, instructor_id, join_code)
			VALUES ($1, $2::uuid, $3)
			ON CONFLICT DO NOTHING
			RETURNING id::text`, name, sess.ID, randomJoinCode()).Scan(&classID)
		if err == nil {
			writeResult(w, map[string]any{
				"redirect": "/instructor/classes/" + classID + "?created=1",
				"success":  "Class created.",
			})
			return
		}
		if !isUniqueViolation(err) {
			resultError(w, "Could not create the class. Try again.")
			return
		}
	}
	resultError(w, "Could not create a unique class code. Try again.")
}

func (s *Server) actionClassJoin(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	code := strings.ToUpper(strings.TrimSpace(data.Get("code")))
	if len(code) != 6 {
		resultError(w, "Enter a 6-character class code.")
		return
	}
	for _, char := range code {
		if !((char >= 'A' && char <= 'Z') || (char >= '0' && char <= '9')) {
			resultError(w, "Enter a 6-character class code.")
			return
		}
	}
	if sess.Role != "student" {
		resultError(w, "Only student accounts can join a class.")
		return
	}
	nextRaw := strings.TrimSpace(data.Get("next"))
	nextPath := ""
	if strings.HasPrefix(nextRaw, "/") && !strings.HasPrefix(nextRaw, "//") && !strings.HasPrefix(nextRaw, "/login") {
		nextPath = nextRaw
	}
	if strings.TrimSpace(sess.FullName) == "" || strings.TrimSpace(sess.StudentID) == "" {
		redirect := "/student/profile?next=" + code
		if nextPath != "" {
			redirect = "/student/profile?next=" + nextPath
		} else {
			redirect = "/student/profile?next=" + "/join/" + code
		}
		writeResult(w, map[string]any{"redirect": redirect})
		return
	}

	var classID, className, requiredFields, domainsJSON string
	var minID, maxID int
	err := s.db.Pool.QueryRow(r.Context(), `
		SELECT id::text, name, COALESCE(required_fields::text, '[]'),
		       COALESCE(allowed_email_domains::text, '[]'),
		       COALESCE(student_id_min, -1)::int, COALESCE(student_id_max, -1)::int
		FROM classes WHERE join_code = $1 LIMIT 1`, code,
	).Scan(&classID, &className, &requiredFields, &domainsJSON, &minID, &maxID)
	if errors.Is(err, pgx.ErrNoRows) {
		resultError(w, "No class was found for that code.")
		return
	}
	if err != nil {
		resultError(w, "Could not load this class. Try again.")
		return
	}

	req := requirementsFromDB(requiredFields, domainsJSON, minID, maxID)
	view := requirementsView(classID, className, req)

	if message := validateJoinEligibility(req, sess.Email, sess.StudentID); message != "" {
		writeResult(w, map[string]any{"error": message, "requirements": view})
		return
	}

	values := map[string]string{}
	if len(req.FieldDefs) > 0 {
		if !data.Has("info0") {
			writeResult(w, map[string]any{"error": nil, "needsDetails": true, "requirements": view})
			return
		}
		for index, field := range req.FieldDefs {
			values[field.Label] = data.Get(fmt.Sprintf("info%d", index))
		}
		if message := validateJoinInfo(req, sess.Email, sess.StudentID, values); message != "" {
			writeResult(w, map[string]any{"error": message, "requirements": view, "needsDetails": true})
			return
		}
	}

	extraInfo := "{}"
	if len(values) > 0 {
		encoded, _ := json.Marshal(values)
		extraInfo = string(encoded)
	}
	tag, err := s.db.Pool.Exec(r.Context(), `
		INSERT INTO enrollments (class_id, student_id, extra_info)
		VALUES ($1::uuid, $2::uuid, $3::jsonb)
		ON CONFLICT (class_id, student_id) DO NOTHING`, classID, sess.ID, extraInfo)
	if err != nil {
		resultError(w, "Could not join this class. Try again.")
		return
	}
	if tag.RowsAffected() > 0 {
		_, _ = s.db.Pool.Exec(r.Context(), `
			INSERT INTO public.notifications (user_id, type, title, body, href, source_key)
			SELECT instructor_id, 'class_joined', 'New student joined',
				coalesce($1::text, 'A student') || ' joined "' || $2::text || '".',
				'/instructor/classes/' || $3::text,
				'class-joined:' || $3::text || ':' || $4::text || ':' || instructor_id::text
			FROM (
				SELECT instructor_id FROM public.classes WHERE id = $3::uuid
				UNION
				SELECT instructor_id FROM public.class_instructors WHERE class_id = $3::uuid
			) recipients
			WHERE public.notification_allowed(recipients.instructor_id, 'class_joined')
			ON CONFLICT (source_key) DO NOTHING`,
			nullableString(sess.FullName), className, classID, sess.ID)
	}

	destination := "/student/classes?joined=1"
	if nextPath != "" {
		destination = nextPath
	}
	writeResult(w, map[string]any{"redirect": destination, "success": "You joined the class."})
}

func (s *Server) actionClassLeave(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	classID := strings.TrimSpace(data.Get("classId"))
	if !isUUID(classID) {
		resultError(w, "Select a valid class.")
		return
	}
	if sess.Role != "student" {
		resultError(w, "Only student accounts can leave a class.")
		return
	}
	ctx := r.Context()
	var one int
	err := s.db.Pool.QueryRow(ctx, `SELECT 1 FROM enrollments WHERE class_id = $1::uuid AND student_id = $2::uuid LIMIT 1`, classID, sess.ID).Scan(&one)
	if errors.Is(err, pgx.ErrNoRows) {
		resultError(w, "You are not enrolled in this class.")
		return
	}
	if err != nil {
		resultError(w, "Could not load your enrollment. Try again.")
		return
	}
	var active int
	err = s.db.Pool.QueryRow(ctx, `
		SELECT 1 FROM attempts a
		JOIN quizzes q ON q.id = a.quiz_id
		WHERE a.student_id = $1::uuid AND q.class_id = $2::uuid
		  AND a.submitted_at IS NULL AND a.ends_at > now()
		LIMIT 1`, sess.ID, classID).Scan(&active)
	if err == nil {
		resultError(w, "Submit or finish your in-progress quiz before leaving this class.")
		return
	}
	if _, err := s.db.Pool.Exec(ctx, `DELETE FROM public.enrollments WHERE class_id = $1::uuid AND student_id = $2::uuid`, classID, sess.ID); err != nil {
		resultError(w, "Could not leave this class. Try again.")
		return
	}
	writeResult(w, map[string]any{"redirect": "/student/classes?left=1", "success": "You left the class."})
}

func (s *Server) actionClassUpdateName(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	classID := strings.TrimSpace(data.Get("classId"))
	name := strings.TrimSpace(data.Get("name"))
	if name == "" {
		resultError(w, "Enter a class name.")
		return
	}
	if len([]rune(name)) > 120 {
		resultError(w, "Class names must be 120 characters or fewer.")
		return
	}
	if message := s.classOwnerError(r.Context(), sess, classID, true); message != "" {
		resultError(w, message)
		return
	}
	tag, err := s.db.Pool.Exec(r.Context(), `UPDATE classes SET name = $1 WHERE id = $2::uuid`, name, classID)
	if err != nil || tag.RowsAffected() == 0 {
		resultError(w, "Could not update the class name: the class is no longer available.")
		return
	}
	resultSuccess(w, "Class name updated.")
}

var validBackgrounds = map[string]bool{
	"emerald": true, "ocean": true, "sunset": true, "violet": true, "amber": true, "slate": true,
}

func (s *Server) actionClassUpdateBackground(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	classID := strings.TrimSpace(data.Get("classId"))
	background := strings.TrimSpace(data.Get("background"))
	if !validBackgrounds[background] {
		resultError(w, "Choose a class background.")
		return
	}
	if message := s.classOwnerError(r.Context(), sess, classID, true); message != "" {
		resultError(w, message)
		return
	}
	tag, err := s.db.Pool.Exec(r.Context(), `UPDATE classes SET background = $1 WHERE id = $2::uuid`, background, classID)
	if err != nil || tag.RowsAffected() == 0 {
		resultError(w, "Could not update the class background: the class is no longer available.")
		return
	}
	resultSuccess(w, "Class background updated.")
}

func (s *Server) actionClassUpdateRequirements(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	classID := strings.TrimSpace(data.Get("classId"))
	if message := s.classOwnerError(r.Context(), sess, classID, true); message != "" {
		resultError(w, message)
		return
	}
	req, parseError := parseRequirementsForm(data)
	if parseError != "" {
		resultError(w, parseError)
		return
	}
	fieldsJSON, _ := json.Marshal(req.FieldDefs)
	if req.FieldDefs == nil {
		fieldsJSON = []byte("[]")
	}
	var minValue, maxValue any
	if req.StudentIDMin != nil {
		minValue = *req.StudentIDMin
	}
	if req.StudentIDMax != nil {
		maxValue = *req.StudentIDMax
	}
	domains := req.EmailDomains
	if domains == nil {
		domains = []string{}
	}
	tag, err := s.db.Pool.Exec(r.Context(), `
		UPDATE public.classes SET
			required_fields = $1::jsonb,
			allowed_email_domains = $2::text[],
			student_id_min = $3,
			student_id_max = $4
		WHERE id = $5::uuid`, string(fieldsJSON), domains, minValue, maxValue, classID)
	if err != nil || tag.RowsAffected() == 0 {
		resultError(w, "Could not save join requirements: the class is no longer available.")
		return
	}
	resultSuccess(w, "Join requirements saved.")
}

func (s *Server) classQuestionImagePaths(ctx context.Context, classID string) []string {
	rows, err := s.db.Pool.Query(ctx, `
		SELECT qu.image_url FROM questions qu
		JOIN quizzes q ON q.id = qu.quiz_id
		WHERE q.class_id = $1::uuid AND qu.image_url IS NOT NULL`, classID)
	if err != nil {
		return nil
	}
	defer rows.Close()
	paths := []string{}
	seen := map[string]bool{}
	for rows.Next() {
		var path string
		if err := rows.Scan(&path); err == nil && path != "" && !seen[path] {
			seen[path] = true
			paths = append(paths, path)
		}
	}
	return paths
}

func (s *Server) actionClassDelete(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	classID := strings.TrimSpace(data.Get("classId"))
	if message := s.classOwnerError(r.Context(), sess, classID, false); message != "" {
		resultError(w, message)
		return
	}
	ctx := r.Context()
	paths := s.classQuestionImagePaths(ctx, classID)
	tag, err := s.db.Pool.Exec(ctx, `DELETE FROM classes WHERE id = $1::uuid AND instructor_id = $2::uuid`, classID, sess.ID)
	if err != nil {
		if strings.Contains(dbMessage(err), "attempts") {
			resultError(w, "This class still has quiz attempts. Delete those quizzes after they finish, then try again.")
			return
		}
		resultError(w, "Could not delete the class. Refresh the page and try again.")
		return
	}
	if tag.RowsAffected() == 0 {
		resultError(w, "Could not delete the class: the class is no longer available.")
		return
	}
	cleanupFailed := s.removeUnusedQuestionImages(ctx, paths)
	destination := "/instructor/classes?deleted=1"
	if cleanupFailed {
		destination += "&storageCleanup=1"
	}
	writeResult(w, map[string]any{"redirect": destination, "success": "The class was deleted."})
}

func (s *Server) actionClassRemoveStudent(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	classID := strings.TrimSpace(data.Get("classId"))
	studentID := strings.TrimSpace(data.Get("studentId"))
	if !isUUID(classID) || !isUUID(studentID) {
		resultError(w, "Select a valid student and class.")
		return
	}
	if sess.Role != "instructor" {
		resultError(w, "You cannot manage this class roster.")
		return
	}
	ctx := r.Context()
	var one int
	err := s.db.Pool.QueryRow(ctx, `
		SELECT 1 FROM public.classes c
		WHERE c.id = $1::uuid AND (
			c.instructor_id = $2::uuid OR EXISTS (
				SELECT 1 FROM public.class_instructors ci
				WHERE ci.class_id = c.id AND ci.instructor_id = $2::uuid
			)
		) LIMIT 1`, classID, sess.ID).Scan(&one)
	if err != nil {
		resultError(w, "You cannot manage this class roster.")
		return
	}
	err = s.db.Pool.QueryRow(ctx, `SELECT 1 FROM public.enrollments WHERE class_id = $1::uuid AND student_id = $2::uuid LIMIT 1`, classID, studentID).Scan(&one)
	if errors.Is(err, pgx.ErrNoRows) {
		resultError(w, "This student is not in the class.")
		return
	}
	err = s.db.Pool.QueryRow(ctx, `
		SELECT 1 FROM public.attempts a
		JOIN public.quizzes q ON q.id = a.quiz_id
		WHERE q.class_id = $1::uuid AND a.student_id = $2::uuid
		  AND a.submitted_at IS NULL AND a.ends_at > now()
		LIMIT 1`, classID, studentID).Scan(&one)
	if err == nil {
		resultError(w, "This student has an active quiz attempt. Remove them after the attempt ends.")
		return
	}
	if _, err := s.db.Pool.Exec(ctx, `DELETE FROM public.enrollments WHERE class_id = $1::uuid AND student_id = $2::uuid`, classID, studentID); err != nil {
		resultError(w, "Could not remove this student. Try again.")
		return
	}
	resultSuccess(w, "Student removed from the class.")
}

func (s *Server) actionClassAddInstructor(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	classID := strings.TrimSpace(data.Get("classId"))
	email := strings.TrimSpace(data.Get("email"))
	if email == "" {
		resultError(w, "Enter the instructor's email address.")
		return
	}
	if message := s.classOwnerError(r.Context(), sess, classID, false); message != "" {
		resultError(w, message)
		return
	}
	err := s.db.WithUser(r.Context(), sess.ID, func(tx pgx.Tx) error {
		_, err := tx.Exec(r.Context(), `SELECT public.add_class_instructor($1::uuid, $2)`, classID, email)
		return err
	})
	if err != nil {
		resultError(w, s.classInstructorError(dbMessage(err)))
		return
	}
	resultSuccess(w, "Invitation sent. The instructor must accept it from their notifications before they become a class admin.")
}

func (s *Server) actionClassCancelInvite(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	classID := strings.TrimSpace(data.Get("classId"))
	instructorID := strings.TrimSpace(data.Get("instructorId"))
	if !isUUID(instructorID) {
		resultError(w, "Select a valid instructor.")
		return
	}
	if message := s.classOwnerError(r.Context(), sess, classID, false); message != "" {
		resultError(w, message)
		return
	}
	err := s.db.WithUser(r.Context(), sess.ID, func(tx pgx.Tx) error {
		_, err := tx.Exec(r.Context(), `SELECT public.cancel_class_invite($1::uuid, $2::uuid)`, classID, instructorID)
		return err
	})
	if err != nil {
		resultError(w, s.classInstructorError(dbMessage(err)))
		return
	}
	resultSuccess(w, "Invitation cancelled.")
}

func (s *Server) actionClassRespondInvite(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	classID := strings.TrimSpace(data.Get("classId"))
	if !isUUID(classID) {
		writeResult(w, map[string]any{"error": "This invitation could not be found."})
		return
	}
	if sess.Role != "instructor" {
		writeResult(w, map[string]any{"error": "Only instructors can respond to class invitations."})
		return
	}
	accept := data.Bool("accept")
	if raw := strings.TrimSpace(data.Get("accept")); raw != "" {
		accept = raw == "true" || raw == "1" || raw == "on"
	}
	err := s.db.WithUser(r.Context(), sess.ID, func(tx pgx.Tx) error {
		if accept {
			_, err := tx.Exec(r.Context(), `SELECT public.accept_class_invite($1::uuid)`, classID)
			return err
		}
		_, err := tx.Exec(r.Context(), `SELECT public.decline_class_invite($1::uuid)`, classID)
		return err
	})
	if err != nil {
		writeResult(w, map[string]any{"error": s.classInstructorError(dbMessage(err))})
		return
	}
	writeResult(w, map[string]any{"error": nil})
}

func (s *Server) actionClassRemoveInstructor(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	classID := strings.TrimSpace(data.Get("classId"))
	instructorID := strings.TrimSpace(data.Get("instructorId"))
	if !isUUID(instructorID) {
		resultError(w, "Select a valid instructor.")
		return
	}
	if message := s.classOwnerError(r.Context(), sess, classID, false); message != "" {
		resultError(w, message)
		return
	}
	err := s.db.WithUser(r.Context(), sess.ID, func(tx pgx.Tx) error {
		_, err := tx.Exec(r.Context(), `SELECT public.remove_class_instructor($1::uuid, $2::uuid)`, classID, instructorID)
		return err
	})
	if err != nil {
		resultError(w, s.classInstructorError(dbMessage(err)))
		return
	}
	resultSuccess(w, "Class instructor settings updated.")
}

func (s *Server) actionClassTransferOwnership(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	classID := strings.TrimSpace(data.Get("classId"))
	instructorID := strings.TrimSpace(data.Get("instructorId"))
	if !isUUID(instructorID) {
		resultError(w, "Select a valid instructor.")
		return
	}
	if message := s.classOwnerError(r.Context(), sess, classID, false); message != "" {
		resultError(w, message)
		return
	}
	err := s.db.WithUser(r.Context(), sess.ID, func(tx pgx.Tx) error {
		_, err := tx.Exec(r.Context(), `SELECT public.transfer_class_ownership($1::uuid, $2::uuid)`, classID, instructorID)
		return err
	})
	if err != nil {
		resultError(w, s.classInstructorError(dbMessage(err)))
		return
	}
	resultSuccess(w, "Class instructor settings updated.")
}
