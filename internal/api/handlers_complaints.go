package api

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

func (s *Server) unreadComplaintCount(ctx context.Context, sess *Session) int {
	var count int
	if sess.Role == "student" {
		_ = s.db.Pool.QueryRow(ctx, `
			SELECT count(*)::int FROM complaint_messages m
			JOIN complaints comp ON comp.id = m.complaint_id
			WHERE comp.student_id = $1::uuid AND m.sender_role = 'instructor' AND m.read_at IS NULL`, sess.ID).Scan(&count)
		return count
	}
	_ = s.db.Pool.QueryRow(ctx, `
		SELECT count(*)::int FROM complaint_messages m
		JOIN complaints comp ON comp.id = m.complaint_id
		JOIN classes c ON c.id = comp.class_id
		WHERE m.sender_role = 'student' AND m.read_at IS NULL AND (
			c.instructor_id = $1::uuid OR EXISTS (
				SELECT 1 FROM class_instructors ci
				WHERE ci.class_id = c.id AND ci.instructor_id = $1::uuid
			)
		)`, sess.ID).Scan(&count)
	return count
}

func (s *Server) handleComplaintsUnread(w http.ResponseWriter, r *http.Request, sess *Session) {
	writeJSON(w, http.StatusOK, map[string]any{"count": s.unreadComplaintCount(r.Context(), sess)})
}

func (s *Server) studentComplaintQuizzes(ctx context.Context, studentID string) ([]map[string]any, error) {
	rows, err := s.db.Pool.Query(ctx, `
		SELECT q.id::text, q.title, c.id::text, c.name, a.id::text
		FROM attempts a
		JOIN quizzes q ON q.id = a.quiz_id
		JOIN classes c ON c.id = q.class_id
		WHERE a.student_id = $1::uuid AND a.submitted_at IS NOT NULL
			AND NOT EXISTS (
				SELECT 1 FROM complaints comp
				WHERE comp.student_id = $1::uuid AND comp.quiz_id = q.id
			)
		ORDER BY a.submitted_at DESC
		LIMIT 100`, studentID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	quizzes := []map[string]any{}
	for rows.Next() {
		var quizID, quizTitle, classID, className, attemptID string
		if err := rows.Scan(&quizID, &quizTitle, &classID, &className, &attemptID); err != nil {
			return nil, err
		}
		quizzes = append(quizzes, map[string]any{
			"quiz_id": quizID, "quiz_title": quizTitle, "class_id": classID,
			"class_name": className, "attempt_id": attemptID,
		})
	}
	return quizzes, rows.Err()
}

func (s *Server) studentComplaints(ctx context.Context, studentID string) ([]map[string]any, error) {
	rows, err := s.db.Pool.Query(ctx, `
		SELECT comp.id::text, comp.quiz_id::text, comp.status, comp.created_at,
			q.title, c.name,
			(SELECT m.body FROM complaint_messages m WHERE m.complaint_id = comp.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1),
			(SELECT m.created_at FROM complaint_messages m WHERE m.complaint_id = comp.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1),
			(SELECT m.sender_role FROM complaint_messages m WHERE m.complaint_id = comp.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1),
			(SELECT count(*) FROM complaint_messages m WHERE m.complaint_id = comp.id)::int,
			(SELECT count(*) FROM complaint_messages m WHERE m.complaint_id = comp.id AND m.sender_role = 'instructor' AND m.read_at IS NULL)::int
		FROM complaints comp
		JOIN quizzes q ON q.id = comp.quiz_id
		JOIN classes c ON c.id = q.class_id
		WHERE comp.student_id = $1::uuid
		ORDER BY coalesce(
			(SELECT max(m.created_at) FROM complaint_messages m WHERE m.complaint_id = comp.id),
			comp.created_at
		) DESC
		LIMIT 200`, studentID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	complaints := []map[string]any{}
	for rows.Next() {
		var id, quizID, status, quizTitle, className string
		var createdAt time.Time
		var lastMessage *string
		var lastMessageAt *time.Time
		var lastRole *string
		var messageCount, unreadCount int
		if err := rows.Scan(&id, &quizID, &status, &createdAt, &quizTitle, &className, &lastMessage, &lastMessageAt, &lastRole, &messageCount, &unreadCount); err != nil {
			return nil, err
		}
		complaints = append(complaints, complaintListItem(id, quizID, "", quizTitle, className, status, createdAt, lastMessage, lastMessageAt, lastRole, messageCount, unreadCount, "", "", ""))
	}
	return complaints, rows.Err()
}

func complaintListItem(id, quizID, classID, quizTitle, className, status string, createdAt time.Time, lastMessage *string, lastMessageAt *time.Time, lastRole *string, messageCount, unreadCount int, studentName, studentIdentifier, fullStudentIdentifier string) map[string]any {
	if status != "closed" {
		status = "open"
	}
	message := ""
	if lastMessage != nil {
		message = *lastMessage
	}
	messageAt := createdAt
	if lastMessageAt != nil {
		messageAt = *lastMessageAt
	}
	role := "student"
	if lastRole != nil && *lastRole == "instructor" {
		role = "instructor"
	}
	item := map[string]any{
		"id": id, "quiz_id": quizID, "quiz_title": quizTitle, "class_name": className,
		"status": status, "created_at": formatTime(&createdAt), "last_message": message,
		"last_message_at": formatTime(&messageAt), "last_sender_role": role,
		"message_count": messageCount, "unread_count": unreadCount,
	}
	if classID != "" {
		item["class_id"] = classID
		item["student_name"] = studentName
		if studentIdentifier != "" {
			item["student_identifier"] = studentIdentifier
		} else {
			item["student_identifier"] = nil
		}
	}
	return item
}

func (s *Server) instructorComplaintQuizzes(ctx context.Context, instructorID string) ([]map[string]any, error) {
	rows, err := s.db.Pool.Query(ctx, `
		SELECT q.id::text, q.title, q.class_id::text, c.name
		FROM quizzes q JOIN classes c ON c.id = q.class_id
		WHERE c.instructor_id = $1::uuid OR EXISTS (
			SELECT 1 FROM class_instructors ci WHERE ci.class_id = c.id AND ci.instructor_id = $1::uuid
		)
		ORDER BY q.created_at DESC LIMIT 200`, instructorID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	quizzes := []map[string]any{}
	for rows.Next() {
		var id, title, classID, className string
		if err := rows.Scan(&id, &title, &classID, &className); err != nil {
			return nil, err
		}
		quizzes = append(quizzes, map[string]any{"id": id, "title": title, "class_id": classID, "class_name": className})
	}
	return quizzes, rows.Err()
}

func (s *Server) handleStudentComplaints(w http.ResponseWriter, r *http.Request, sess *Session) {
	ctx := r.Context()
	quizzes, err := s.studentComplaintQuizzes(ctx, sess.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load your complaints.")
		return
	}
	complaints, err := s.studentComplaints(ctx, sess.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load your complaints.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"quizzes": quizzes, "complaints": complaints})
}

func (s *Server) handleStudentComplaintQuizzes(w http.ResponseWriter, r *http.Request, sess *Session) {
	quizzes, err := s.studentComplaintQuizzes(r.Context(), sess.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load your quizzes.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"quizzes": quizzes})
}

func (s *Server) handleInstructorComplaints(w http.ResponseWriter, r *http.Request, sess *Session) {
	ctx := r.Context()
	query := r.URL.Query()
	classID := strings.TrimSpace(query.Get("classId"))
	if !isUUID(classID) {
		classID = ""
	}
	quizID := strings.TrimSpace(query.Get("quizId"))
	if !isUUID(quizID) {
		quizID = ""
	}
	status := strings.TrimSpace(query.Get("status"))
	if status != "open" && status != "closed" {
		status = ""
	}
	var classValue, quizValue, statusValue any
	if classID != "" {
		classValue = classID
	}
	if quizID != "" {
		quizValue = quizID
	}
	if status != "" {
		statusValue = status
	}

	managedRows, err := s.db.Pool.Query(ctx, `
		SELECT c.id::text, c.name FROM classes c
		WHERE c.instructor_id = $1::uuid OR EXISTS (
			SELECT 1 FROM class_instructors ci WHERE ci.class_id = c.id AND ci.instructor_id = $1::uuid
		)
		ORDER BY c.name`, sess.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load complaints.")
		return
	}
	classes := []map[string]any{}
	classIDs := []string{}
	for managedRows.Next() {
		var id, name string
		if managedRows.Scan(&id, &name) == nil {
			classes = append(classes, map[string]any{"id": id, "name": name})
			classIDs = append(classIDs, id)
		}
	}
	managedRows.Close()

	complaints := []map[string]any{}
	if len(classIDs) > 0 {
		rows, err := s.db.Pool.Query(ctx, `
			SELECT comp.id::text, comp.quiz_id::text, comp.class_id::text, comp.status, comp.created_at,
				q.title, c.name, s.full_name, s.student_id,
				(SELECT m.body FROM complaint_messages m WHERE m.complaint_id = comp.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1),
				(SELECT m.created_at FROM complaint_messages m WHERE m.complaint_id = comp.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1),
				(SELECT m.sender_role FROM complaint_messages m WHERE m.complaint_id = comp.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1),
				(SELECT count(*) FROM complaint_messages m WHERE m.complaint_id = comp.id)::int,
				(SELECT count(*) FROM complaint_messages m WHERE m.complaint_id = comp.id AND m.sender_role = 'student' AND m.read_at IS NULL)::int
			FROM complaints comp
			JOIN quizzes q ON q.id = comp.quiz_id
			JOIN classes c ON c.id = comp.class_id
			LEFT JOIN profiles s ON s.id = comp.student_id
			WHERE comp.class_id = ANY($1::uuid[])
				AND ($2::uuid IS NULL OR comp.class_id = $2::uuid)
				AND ($3::uuid IS NULL OR comp.quiz_id = $3::uuid)
				AND ($4::text IS NULL OR comp.status = $4::text)
			ORDER BY coalesce(
				(SELECT max(m.created_at) FROM complaint_messages m WHERE m.complaint_id = comp.id),
				comp.created_at
			) DESC
			LIMIT 200`, uuidArray(classIDs), classValue, quizValue, statusValue)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "Could not load complaints.")
			return
		}
		for rows.Next() {
			var id, qID, cID, compStatus, quizTitle, className string
			var createdAt time.Time
			var studentName, studentIdentifier, lastMessage, lastRole *string
			var lastMessageAt *time.Time
			var messageCount, unreadCount int
			if err := rows.Scan(&id, &qID, &cID, &compStatus, &createdAt, &quizTitle, &className, &studentName, &studentIdentifier, &lastMessage, &lastMessageAt, &lastRole, &messageCount, &unreadCount); err != nil {
				continue
			}
			name := "Student"
			if studentName != nil && strings.TrimSpace(*studentName) != "" {
				name = *studentName
			}
			identifier := ""
			if studentIdentifier != nil {
				identifier = *studentIdentifier
			}
			complaints = append(complaints, complaintListItem(id, qID, cID, quizTitle, className, compStatus, createdAt, lastMessage, lastMessageAt, lastRole, messageCount, unreadCount, name, identifier, identifier))
		}
		rows.Close()
	}
	quizzes, _ := s.instructorComplaintQuizzes(ctx, sess.ID)
	writeJSON(w, http.StatusOK, map[string]any{"complaints": complaints, "classes": classes, "quizzes": quizzes})
}

func (s *Server) complaintDetail(ctx context.Context, complaintID, viewerID, role string) (map[string]any, error) {
	if role != "student" && role != "instructor" {
		return nil, nil
	}
	var id, quizID, classID, status, quizTitle, className, studentID string
	var createdAt time.Time
	var studentName, studentIdentifier *string
	err := s.db.Pool.QueryRow(ctx, `
		SELECT comp.id::text, comp.quiz_id::text, comp.class_id::text, comp.status, comp.created_at,
			comp.student_id::text, q.title, c.name, s.full_name, s.student_id
		FROM complaints comp
		JOIN quizzes q ON q.id = comp.quiz_id
		JOIN classes c ON c.id = comp.class_id
		LEFT JOIN profiles s ON s.id = comp.student_id
		WHERE comp.id = $1::uuid AND (
			($3 = 'student' AND comp.student_id = $2::uuid)
			OR ($3 = 'instructor' AND (
				c.instructor_id = $2::uuid OR EXISTS (
					SELECT 1 FROM class_instructors ci WHERE ci.class_id = c.id AND ci.instructor_id = $2::uuid
				)
			))
		) LIMIT 1`, complaintID, viewerID, role).Scan(
		&id, &quizID, &classID, &status, &createdAt, &studentID, &quizTitle, &className, &studentName, &studentIdentifier)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if status != "closed" {
		status = "open"
	}
	messages := []map[string]any{}
	rows, err := s.db.Pool.Query(ctx, `
		SELECT m.id::text, m.complaint_id::text, m.sender_id::text, m.sender_role, m.body,
			m.read_at, m.created_at, p.full_name
		FROM complaint_messages m
		LEFT JOIN profiles p ON p.id = m.sender_id
		WHERE m.complaint_id = $1::uuid
		ORDER BY m.created_at ASC, m.id ASC`, complaintID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var messageID, messageComplaintID, body, senderRole string
		var senderID, senderName *string
		var readAt *time.Time
		var messageCreatedAt time.Time
		if err := rows.Scan(&messageID, &messageComplaintID, &senderID, &senderRole, &body, &readAt, &messageCreatedAt, &senderName); err != nil {
			return nil, err
		}
		if senderRole != "instructor" {
			senderRole = "student"
		}
		var senderValue any
		if senderID != nil {
			senderValue = *senderID
		}
		var readValue any
		if readAt != nil {
			readValue = formatTime(readAt)
		}
		name := ""
		if senderName != nil {
			name = *senderName
		}
		if name == "" {
			if senderRole == "instructor" {
				name = "Instructor"
			} else {
				name = "Student"
			}
		}
		messages = append(messages, map[string]any{
			"id": messageID, "complaint_id": messageComplaintID, "sender_id": senderValue,
			"sender_role": senderRole, "body": body, "read_at": readValue,
			"created_at": formatTime(&messageCreatedAt), "sender_name": name,
		})
	}
	name := "Student"
	if studentName != nil && strings.TrimSpace(*studentName) != "" {
		name = *studentName
	}
	var identifierValue any
	if studentIdentifier != nil && *studentIdentifier != "" {
		identifierValue = *studentIdentifier
	}
	return map[string]any{
		"id": id, "quiz_id": quizID, "quiz_title": quizTitle, "class_id": classID,
		"class_name": className, "status": status, "created_at": formatTime(&createdAt),
		"student_id": studentID, "student_name": name,
		"student_identifier": identifierValue, "messages": messages,
	}, nil
}

func (s *Server) handleComplaintDetail(w http.ResponseWriter, r *http.Request, sess *Session) {
	complaintID := r.PathValue("complaintId")
	if !isUUID(complaintID) {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	detail, err := s.complaintDetail(r.Context(), complaintID, sess.ID, sess.Role)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load this complaint.")
		return
	}
	if detail == nil {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	writeJSON(w, http.StatusOK, detail)
}

func (s *Server) pendingInvites(ctx context.Context, instructorID string) ([]map[string]any, error) {
	rows, err := s.db.Pool.Query(ctx, `
		SELECT inv.class_id::text, inv.created_at, c.name, inviter.full_name
		FROM public.class_instructor_invites inv
		JOIN public.classes c ON c.id = inv.class_id
		LEFT JOIN public.profiles inviter ON inviter.id = inv.invited_by
		WHERE inv.instructor_id = $1::uuid
		ORDER BY inv.created_at DESC`, instructorID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	invites := []map[string]any{}
	for rows.Next() {
		var classID, className string
		var createdAt time.Time
		var inviterName *string
		if err := rows.Scan(&classID, &createdAt, &className, &inviterName); err != nil {
			return nil, err
		}
		var inviterValue any
		if inviterName != nil {
			inviterValue = *inviterName
		}
		invites = append(invites, map[string]any{
			"classId": classID, "className": className, "inviterName": inviterValue,
			"createdAt": formatTime(&createdAt),
		})
	}
	return invites, rows.Err()
}

func (s *Server) handleInstructorInvitations(w http.ResponseWriter, r *http.Request, sess *Session) {
	invites, err := s.pendingInvites(r.Context(), sess.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load invitations.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"invites": invites})
}
