package api

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

type instructorClass struct {
	ID                string `json:"id"`
	Name              string `json:"name"`
	JoinCode          string `json:"join_code"`
	CreatedAt         string `json:"created_at"`
	InstructorID      string `json:"instructor_id"`
	Background        string `json:"background"`
	StudentCount      int    `json:"student_count"`
	QuizCount         int    `json:"quiz_count"`
	DraftCount        int    `json:"draft_count"`
	CoInstructorCount int    `json:"co_instructor_count"`
}

func (s *Server) instructorClasses(ctx context.Context, instructorID string) ([]instructorClass, error) {
	rows, err := s.db.Pool.Query(ctx, `
		SELECT c.id::text, c.name, c.join_code, c.created_at, c.instructor_id::text,
			COALESCE(c.background, 'emerald'),
			(SELECT count(*)::int FROM enrollments e WHERE e.class_id = c.id),
			(SELECT count(*)::int FROM quizzes q WHERE q.class_id = c.id AND q.status = 'published'),
			(SELECT count(*)::int FROM quizzes q WHERE q.class_id = c.id AND q.status = 'draft'),
			(SELECT count(*)::int FROM class_instructors ci WHERE ci.class_id = c.id)
		FROM classes c
		WHERE c.id IN (
			SELECT id FROM classes WHERE instructor_id = $1::uuid
			UNION
			SELECT class_id FROM class_instructors WHERE instructor_id = $1::uuid
		)
		ORDER BY c.created_at DESC`, instructorID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	classes := []instructorClass{}
	for rows.Next() {
		var item instructorClass
		var createdAt time.Time
		if err := rows.Scan(&item.ID, &item.Name, &item.JoinCode, &createdAt, &item.InstructorID, &item.Background,
			&item.StudentCount, &item.QuizCount, &item.DraftCount, &item.CoInstructorCount); err != nil {
			return nil, err
		}
		item.CreatedAt = formatTime(&createdAt)
		classes = append(classes, item)
	}
	return classes, rows.Err()
}

func classIDList(classes []instructorClass) []string {
	ids := make([]string, 0, len(classes))
	for _, class := range classes {
		ids = append(ids, class.ID)
	}
	return ids
}

func (s *Server) handleInstructorOverview(w http.ResponseWriter, r *http.Request, sess *Session) {
	ctx := r.Context()
	classes, err := s.instructorClasses(ctx, sess.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load the dashboard.")
		return
	}
	classIDs := classIDList(classes)
	totalStudents := 0
	totalQuizzes := 0
	publishedQuizzes := 0
	totalAttempts := 0
	submittedAttempts := 0
	inProgressAttempts := 0
	var averagePercent any
	openComplaints := 0
	quizScores := []map[string]any{}
	classStudents := []map[string]any{}
	classStudentCounts := map[string]int{}

	if len(classIDs) > 0 {
		array := uuidArray(classIDs)
		_ = s.db.Pool.QueryRow(ctx, `SELECT count(DISTINCT student_id)::int FROM enrollments WHERE class_id = ANY($1::uuid[])`, array).Scan(&totalStudents)
		_ = s.db.Pool.QueryRow(ctx, `
			SELECT count(*)::int, count(*) FILTER (WHERE status = 'published')::int
			FROM public.quizzes WHERE class_id = ANY($1::uuid[])`, array).Scan(&totalQuizzes, &publishedQuizzes)
		_ = s.db.Pool.QueryRow(ctx, `
			SELECT count(*)::int,
				count(*) FILTER (WHERE a.submitted_at IS NOT NULL)::int,
				count(*) FILTER (WHERE a.submitted_at IS NULL AND a.ends_at > now())::int
			FROM public.attempts a JOIN public.quizzes q ON q.id = a.quiz_id
			WHERE q.class_id = ANY($1::uuid[])`, array).Scan(&totalAttempts, &submittedAttempts, &inProgressAttempts)
		var avg *float64
		_ = s.db.Pool.QueryRow(ctx, `
			SELECT avg(CASE WHEN qp.total_points > 0 THEN least(100, a.score / qp.total_points * 100) END)::float
			FROM public.attempts a
			JOIN public.quizzes q ON q.id = a.quiz_id
			CROSS JOIN LATERAL (SELECT sum(qu.points) AS total_points FROM public.questions qu WHERE qu.quiz_id = q.id) qp
			WHERE q.class_id = ANY($1::uuid[]) AND a.submitted_at IS NOT NULL AND a.score IS NOT NULL`, array).Scan(&avg)
		if avg != nil {
			averagePercent = *avg
		}
		_ = s.db.Pool.QueryRow(ctx, `
			SELECT count(*)::int FROM public.complaints
			WHERE class_id = ANY($1::uuid[]) AND status = 'open'`, array).Scan(&openComplaints)

		enrollmentRows, err := s.db.Pool.Query(ctx, `
			SELECT class_id::text, count(*)::int FROM enrollments
			WHERE class_id = ANY($1::uuid[]) GROUP BY class_id`, array)
		if err == nil {
			for enrollmentRows.Next() {
				var id string
				var count int
				if enrollmentRows.Scan(&id, &count) == nil {
					classStudentCounts[id] = count
				}
			}
			enrollmentRows.Close()
		}

		scoreRows, err := s.db.Pool.Query(ctx, `
			SELECT q.id::text, q.title, c.name, q.start_at, count(a.id)::int,
				avg(CASE WHEN qp.total_points > 0 THEN least(100, a.score / qp.total_points * 100) END)::float
			FROM public.quizzes q
			JOIN public.classes c ON c.id = q.class_id
			CROSS JOIN LATERAL (SELECT sum(qu.points) AS total_points FROM public.questions qu WHERE qu.quiz_id = q.id) qp
			JOIN public.attempts a ON a.quiz_id = q.id AND a.submitted_at IS NOT NULL AND a.score IS NOT NULL
			WHERE q.class_id = ANY($1::uuid[])
			GROUP BY q.id, q.title, c.name, q.start_at
			HAVING avg(CASE WHEN qp.total_points > 0 THEN least(100, a.score / qp.total_points * 100) END) IS NOT NULL
			ORDER BY q.start_at DESC LIMIT 6`, array)
		if err == nil {
			for scoreRows.Next() {
				var id, title, className string
				var startAt time.Time
				var submitted int
				var avg float64
				if scoreRows.Scan(&id, &title, &startAt, &submitted, &avg) == nil {
					quizScores = append(quizScores, map[string]any{
						"id": id, "title": title, "className": className, "start_at": formatTime(&startAt),
						"averagePercent": avg, "submitted": submitted,
					})
				}
			}
			scoreRows.Close()
		}
		for left, right := 0, len(quizScores)-1; left < right; left, right = left+1, right-1 {
			quizScores[left], quizScores[right] = quizScores[right], quizScores[left]
		}

		classAverages := map[string]*float64{}
		avgRows, err := s.db.Pool.Query(ctx, `
			SELECT q.class_id::text,
				avg(CASE WHEN qp.total_points > 0 THEN least(100, a.score / qp.total_points * 100) END)::float
			FROM public.attempts a
			JOIN public.quizzes q ON q.id = a.quiz_id
			CROSS JOIN LATERAL (SELECT sum(qu.points) AS total_points FROM public.questions qu WHERE qu.quiz_id = q.id) qp
			WHERE q.class_id = ANY($1::uuid[]) AND a.submitted_at IS NOT NULL AND a.score IS NOT NULL
			GROUP BY q.class_id`, array)
		if err == nil {
			for avgRows.Next() {
				var id string
				var avg *float64
				if avgRows.Scan(&id, &avg) == nil {
					classAverages[id] = avg
				}
			}
			avgRows.Close()
		}
		for _, class := range classes {
			var classAverage any
			if value, ok := classAverages[class.ID]; ok && value != nil {
				classAverage = *value
			}
			classStudents = append(classStudents, map[string]any{
				"id": class.ID, "name": class.Name, "students": classStudentCounts[class.ID],
				"averagePercent": classAverage,
			})
		}
		for i := 0; i < len(classStudents); i++ {
			for j := i + 1; j < len(classStudents); j++ {
				leftCount, _ := classStudents[i]["students"].(int)
				rightCount, _ := classStudents[j]["students"].(int)
				if rightCount > leftCount {
					classStudents[i], classStudents[j] = classStudents[j], classStudents[i]
				}
			}
		}
		if len(classStudents) > 6 {
			classStudents = classStudents[:6]
		}
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"classes": classes, "totalStudents": totalStudents, "totalQuizzes": totalQuizzes,
		"publishedQuizzes": publishedQuizzes, "totalAttempts": totalAttempts,
		"submittedAttempts": submittedAttempts, "inProgressAttempts": inProgressAttempts,
		"averagePercent": averagePercent, "openComplaints": openComplaints,
		"quizScores": quizScores, "classStudents": classStudents,
	})
}

func (s *Server) handleInstructorClasses(w http.ResponseWriter, r *http.Request, sess *Session) {
	ctx := r.Context()
	classes, err := s.instructorClasses(ctx, sess.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load your classes.")
		return
	}
	invites, _ := s.pendingInvites(ctx, sess.ID)
	writeJSON(w, http.StatusOK, map[string]any{"classes": classes, "invites": invites, "userId": sess.ID})
}

func (s *Server) handleInstructorClassDetail(w http.ResponseWriter, r *http.Request, sess *Session) {
	classID := r.PathValue("classId")
	if !isUUID(classID) {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	ctx := r.Context()
	var name, joinCode, background, requiredFields, domainsJSON string
	var createdAt time.Time
	var instructorID string
	var minID, maxID int
	err := s.db.Pool.QueryRow(ctx, `
		SELECT c.id::text, c.name, c.join_code, c.created_at, c.instructor_id::text,
			COALESCE(c.required_fields::text, '[]'), COALESCE(c.allowed_email_domains::text, '[]'),
			COALESCE(c.student_id_min, -1)::int, COALESCE(c.student_id_max, -1)::int,
			COALESCE(c.background, 'emerald')
		FROM classes c
		WHERE c.id = $1::uuid AND (
			c.instructor_id = $2::uuid OR EXISTS (
				SELECT 1 FROM class_instructors ci WHERE ci.class_id = c.id AND ci.instructor_id = $2::uuid
			)
		) LIMIT 1`, classID, sess.ID).Scan(
		&classID, &name, &joinCode, &createdAt, &instructorID, &requiredFields, &domainsJSON, &minID, &maxID, &background)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load this class.")
		return
	}
	req := requirementsFromDB(requiredFields, domainsJSON, minID, maxID)

	search := strings.TrimSpace(r.URL.Query().Get("q"))
	if len([]rune(search)) > 100 {
		search = string([]rune(search)[:100])
	}
	searchPattern := ""
	if search != "" {
		searchPattern = "%" + search + "%"
	}
	const pageSize = 25
	requestedPage := parsePageParam(r, "page")

	var totalStudents int
	_ = s.db.Pool.QueryRow(ctx, `
		SELECT count(*)::int FROM enrollments e JOIN profiles p ON p.id = e.student_id
		WHERE e.class_id = $1::uuid AND (
			$2::text = '' OR COALESCE(p.full_name, '') ILIKE $2 OR COALESCE(p.student_id, '') ILIKE $2 OR COALESCE(p.email, '') ILIKE $2
		)`, classID, searchPattern).Scan(&totalStudents)
	totalPages := int(math.Ceil(float64(totalStudents) / float64(pageSize)))
	if totalPages < 1 {
		totalPages = 1
	}
	currentPage := requestedPage
	if currentPage > totalPages {
		currentPage = totalPages
	}
	var totalEnrolled int
	_ = s.db.Pool.QueryRow(ctx, `SELECT count(*)::int FROM enrollments WHERE class_id = $1::uuid`, classID).Scan(&totalEnrolled)

	rows, err := s.db.Pool.Query(ctx, `
		SELECT e.student_id::text, e.joined_at, COALESCE(e.extra_info::text, '{}'),
			p.full_name, p.student_id, p.email
		FROM enrollments e JOIN profiles p ON p.id = e.student_id
		WHERE e.class_id = $1::uuid AND (
			$2::text = '' OR COALESCE(p.full_name, '') ILIKE $2 OR COALESCE(p.student_id, '') ILIKE $2 OR COALESCE(p.email, '') ILIKE $2
		)
		ORDER BY e.joined_at ASC, e.student_id ASC
		LIMIT $3 OFFSET $4`, classID, searchPattern, pageSize, (currentPage-1)*pageSize)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load the roster.")
		return
	}
	enrollments := []map[string]any{}
	for rows.Next() {
		var studentID, extraInfo string
		var joinedAt time.Time
		var fullName, studentIdentifier, email *string
		if err := rows.Scan(&studentID, &joinedAt, &extraInfo, &fullName, &studentIdentifier, &email); err != nil {
			continue
		}
		extra := map[string]any{}
		_ = json.Unmarshal([]byte(extraInfo), &extra)
		if extra == nil {
			extra = map[string]any{}
		}
		var fullNameValue, identifierValue, emailValue any
		if fullName != nil {
			fullNameValue = *fullName
		}
		if studentIdentifier != nil {
			identifierValue = *studentIdentifier
		}
		if email != nil {
			emailValue = *email
		}
		enrollments = append(enrollments, map[string]any{
			"student_id": studentID, "joined_at": formatTime(&joinedAt), "extra_info": extra,
			"full_name": fullNameValue, "student_identifier": identifierValue, "email": emailValue,
		})
	}
	rows.Close()

	writeJSON(w, http.StatusOK, map[string]any{
		"class": map[string]any{
			"id": classID, "name": name, "join_code": joinCode, "created_at": formatTime(&createdAt),
			"instructor_id": instructorID, "background": background,
		},
		"requirements": requirementsObject(req), "enrollments": enrollments,
		"totalStudents": totalStudents, "totalEnrolled": totalEnrolled,
		"currentPage": currentPage, "totalPages": totalPages, "search": search, "pageSize": pageSize,
		"userId": sess.ID,
	})
}

func (s *Server) handleInstructorClassSettings(w http.ResponseWriter, r *http.Request, sess *Session) {
	classID := r.PathValue("classId")
	if !isUUID(classID) {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	ctx := r.Context()
	var name, instructorID, background, requiredFields, domainsJSON string
	var minID, maxID int
	err := s.db.Pool.QueryRow(ctx, `
		SELECT name, instructor_id::text, COALESCE(required_fields::text, '[]'),
			COALESCE(allowed_email_domains::text, '[]'),
			COALESCE(student_id_min, -1)::int, COALESCE(student_id_max, -1)::int,
			COALESCE(background, 'emerald')
		FROM public.classes WHERE id = $1::uuid LIMIT 1`, classID).Scan(
		&name, &instructorID, &requiredFields, &domainsJSON, &minID, &maxID, &background)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load class settings.")
		return
	}
	var one int
	err = s.db.Pool.QueryRow(ctx, `
		SELECT 1 FROM public.classes c
		WHERE c.id = $1::uuid AND (
			c.instructor_id = $2::uuid OR EXISTS (
				SELECT 1 FROM public.class_instructors ci WHERE ci.class_id = c.id AND ci.instructor_id = $2::uuid
			)
		) LIMIT 1`, classID, sess.ID).Scan(&one)
	if err != nil {
		writeJSON(w, http.StatusForbidden, map[string]any{"redirect": "/instructor/classes/" + classID, "error": "You cannot manage this class."})
		return
	}
	req := requirementsFromDB(requiredFields, domainsJSON, minID, maxID)

	instructors := []map[string]any{}
	rows, err := s.db.Pool.Query(ctx, `
		SELECT p.id::text, COALESCE(p.full_name, ''), COALESCE(p.email, ''), (p.id = c.instructor_id)
		FROM public.classes c
		JOIN public.profiles p ON p.id = c.instructor_id OR EXISTS (
			SELECT 1 FROM public.class_instructors ci WHERE ci.class_id = c.id AND ci.instructor_id = p.id
		)
		WHERE c.id = $1::uuid
		ORDER BY (p.id = c.instructor_id) DESC, p.full_name, p.email`, classID)
	if err == nil {
		for rows.Next() {
			var id, fullName, email string
			var owner bool
			if rows.Scan(&id, &fullName, &email, &owner) == nil {
				instructors = append(instructors, map[string]any{
					"instructor_id": id, "full_name": fullName, "email": email, "is_owner": owner,
				})
			}
		}
		rows.Close()
	}
	invites := []map[string]any{}
	inviteRows, err := s.db.Pool.Query(ctx, `
		SELECT p.id::text, COALESCE(p.full_name, ''), COALESCE(p.email, ''), inv.created_at
		FROM public.class_instructor_invites inv
		JOIN public.profiles p ON p.id = inv.instructor_id
		WHERE inv.class_id = $1::uuid
		ORDER BY inv.created_at DESC`, classID)
	if err == nil {
		for inviteRows.Next() {
			var id, fullName, email string
			var createdAt time.Time
			if inviteRows.Scan(&id, &fullName, &email, &createdAt) == nil {
				invites = append(invites, map[string]any{
					"instructor_id": id, "full_name": fullName, "email": email,
					"created_at": formatTime(&createdAt),
				})
			}
		}
		inviteRows.Close()
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"class": map[string]any{
			"id": classID, "name": name, "instructor_id": instructorID, "background": background,
		},
		"isOwner": instructorID == sess.ID, "requirements": requirementsObject(req),
		"instructors": instructors, "pendingInvites": invites, "userId": sess.ID,
	})
}

func (s *Server) handleInstructorQuizzes(w http.ResponseWriter, r *http.Request, sess *Session) {
	ctx := r.Context()
	classes, err := s.instructorClasses(ctx, sess.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load quizzes.")
		return
	}
	classIDs := classIDList(classes)
	search := strings.TrimSpace(r.URL.Query().Get("search"))
	if len([]rune(search)) > 100 {
		search = string([]rune(search)[:100])
	}
	searchPattern := ""
	if search != "" {
		searchPattern = "%" + search + "%"
	}
	const pageSize = 20
	requestedPage := parsePageParam(r, "page")
	classNames := map[string]string{}
	for _, class := range classes {
		classNames[class.ID] = class.Name
	}
	totalQuizCount := 0
	publishedQuizCount := 0
	draftQuizCount := 0
	quizzes := []map[string]any{}
	pageCount := 1
	currentPage := 1
	if len(classIDs) > 0 {
		array := uuidArray(classIDs)
		_ = s.db.Pool.QueryRow(ctx, `
			SELECT count(*)::int,
				count(*) FILTER (WHERE status = 'published')::int,
				count(*) FILTER (WHERE status = 'draft')::int
			FROM quizzes
			WHERE class_id = ANY($1::uuid[]) AND (
				$2::text = '' OR title ILIKE $2 OR class_id IN (SELECT id FROM classes WHERE name ILIKE $2)
			)`, array, searchPattern).Scan(&totalQuizCount, &publishedQuizCount, &draftQuizCount)
		pageCount = int(math.Ceil(float64(totalQuizCount) / float64(pageSize)))
		if pageCount < 1 {
			pageCount = 1
		}
		currentPage = requestedPage
		if currentPage > pageCount {
			currentPage = pageCount
		}
		rows, err := s.db.Pool.Query(ctx, `
			SELECT id::text, class_id::text, title, start_at, join_window_minutes, duration_minutes, status, created_at,
				(SELECT count(*)::int FROM questions qu WHERE qu.quiz_id = quizzes.id)
			FROM quizzes
			WHERE class_id = ANY($1::uuid[]) AND (
				$2::text = '' OR title ILIKE $2 OR class_id IN (SELECT id FROM classes WHERE name ILIKE $2)
			)
			ORDER BY created_at DESC, id ASC
			LIMIT $3 OFFSET $4`, array, searchPattern, pageSize, (currentPage-1)*pageSize)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "Could not load quizzes.")
			return
		}
		for rows.Next() {
			var id, classID, title, status string
			var startAt, createdAt time.Time
			var joinWindow, duration, questionCount int
			if rows.Scan(&id, &classID, &title, &startAt, &joinWindow, &duration, &status, &createdAt, &questionCount) == nil {
				quizzes = append(quizzes, map[string]any{
					"id": id, "class_id": classID, "title": title, "start_at": formatTime(&startAt),
					"join_window_minutes": joinWindow, "duration_minutes": duration, "status": status,
					"created_at": formatTime(&createdAt), "questionCount": questionCount,
				})
			}
		}
		rows.Close()
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"classes": classes, "quizzes": quizzes, "totalQuizCount": totalQuizCount,
		"publishedQuizCount": publishedQuizCount, "draftQuizCount": draftQuizCount,
		"pageCount": pageCount, "currentPage": currentPage, "classNameById": classNames,
		"search": search, "pageSize": pageSize,
	})
}

func (s *Server) handleInstructorResults(w http.ResponseWriter, r *http.Request, sess *Session) {
	ctx := r.Context()
	classes, err := s.instructorClasses(ctx, sess.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load results.")
		return
	}
	classIDs := classIDList(classes)
	classNames := map[string]string{}
	for _, class := range classes {
		classNames[class.ID] = class.Name
	}
	const pageSize = 20
	requestedPage := parsePageParam(r, "page")
	totalQuizCount := 0
	publishedCount := 0
	draftCount := 0
	quizzes := []map[string]any{}
	pageCount := 1
	currentPage := 1
	if len(classIDs) > 0 {
		array := uuidArray(classIDs)
		_ = s.db.Pool.QueryRow(ctx, `
			SELECT count(*)::int, count(*) FILTER (WHERE status = 'published')::int, count(*) FILTER (WHERE status = 'draft')::int
			FROM quizzes WHERE class_id = ANY($1::uuid[])`, array).Scan(&totalQuizCount, &publishedCount, &draftCount)
		pageCount = int(math.Ceil(float64(totalQuizCount) / float64(pageSize)))
		if pageCount < 1 {
			pageCount = 1
		}
		currentPage = requestedPage
		if currentPage > pageCount {
			currentPage = pageCount
		}
		rows, err := s.db.Pool.Query(ctx, `
			SELECT id::text, class_id::text, title, start_at, join_window_minutes, duration_minutes, status
			FROM quizzes WHERE class_id = ANY($1::uuid[])
			ORDER BY start_at DESC, id ASC LIMIT $2 OFFSET $3`, array, pageSize, (currentPage-1)*pageSize)
		if err == nil {
			for rows.Next() {
				var id, classID, title, status string
				var startAt time.Time
				var joinWindow, duration int
				if rows.Scan(&id, &classID, &title, &startAt, &joinWindow, &duration, &status) == nil {
					quizzes = append(quizzes, map[string]any{
						"id": id, "class_id": classID, "title": title, "start_at": formatTime(&startAt),
						"join_window_minutes": joinWindow, "duration_minutes": duration, "status": status,
					})
				}
			}
			rows.Close()
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"quizzes": quizzes, "totalQuizCount": totalQuizCount, "publishedCount": publishedCount,
		"draftCount": draftCount, "pageCount": pageCount, "currentPage": currentPage,
		"classNameById": classNames, "pageSize": pageSize,
	})
}

func (s *Server) handleInstructorQuizDetail(w http.ResponseWriter, r *http.Request, sess *Session) {
	quizID := r.PathValue("quizId")
	if !isUUID(quizID) {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	ctx := r.Context()
	allowed, err := s.canManageQuiz(ctx, quizID, sess.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load this quiz.")
		return
	}
	if !allowed {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	var shuffleQuestions, shuffleOptions, onePerPage, showAnswers bool
	var joinWindow, duration int
	var startAt time.Time
	var classIDValue, title, status, gradeRelease, audience string
	err = s.db.Pool.QueryRow(ctx, `
		SELECT class_id::text, title, start_at, join_window_minutes, duration_minutes,
		       shuffle_questions, shuffle_options, one_per_page, show_answers_to_students,
		       status, grade_release, COALESCE(audience, 'class')
		FROM quizzes WHERE id = $1::uuid LIMIT 1`, quizID).Scan(
		&classIDValue, &title, &startAt, &joinWindow, &duration,
		&shuffleQuestions, &shuffleOptions, &onePerPage, &showAnswers,
		&status, &gradeRelease, &audience)
	_ = showAnswers
	if err != nil {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	var className string
	_ = s.db.Pool.QueryRow(ctx, `SELECT name FROM classes WHERE id = $1::uuid LIMIT 1`, classIDValue).Scan(&className)

	type optionItem struct {
		ID          string
		QuestionID  string
		Text        string
		Position    int
		RawImageURL string
	}
	type questionItem struct {
		ID          string
		Text        string
		Points      float64
		Position    int
		RawImageURL string
		CancelledAt *time.Time
	}
	qRows, err := s.db.Pool.Query(ctx, `
		SELECT id::text, COALESCE(text, ''), points::float, position, COALESCE(image_url, ''), cancelled_at
		FROM questions WHERE quiz_id = $1::uuid ORDER BY position`, quizID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load this quiz.")
		return
	}
	questions := []questionItem{}
	for qRows.Next() {
		var item questionItem
		if qRows.Scan(&item.ID, &item.Text, &item.Points, &item.Position, &item.RawImageURL, &item.CancelledAt) == nil {
			questions = append(questions, item)
		}
	}
	qRows.Close()
	questionIDs := make([]string, 0, len(questions))
	for _, question := range questions {
		questionIDs = append(questionIDs, question.ID)
	}
	optionsByQuestion := map[string][]optionItem{}
	correctByQuestion := map[string]string{}
	if len(questionIDs) > 0 {
		array := uuidArray(questionIDs)
		optRows, err := s.db.Pool.Query(ctx, `
			SELECT id::text, question_id::text, COALESCE(text, ''), position, COALESCE(image_url, '')
			FROM options WHERE question_id = ANY($1::uuid[]) ORDER BY position`, array)
		if err == nil {
			for optRows.Next() {
				var item optionItem
				if optRows.Scan(&item.ID, &item.QuestionID, &item.Text, &item.Position, &item.RawImageURL) == nil {
					optionsByQuestion[item.QuestionID] = append(optionsByQuestion[item.QuestionID], item)
				}
			}
			optRows.Close()
		}
		if rows, err := s.db.Pool.Query(ctx, `SELECT question_id::text, option_id::text FROM correct_options WHERE question_id = ANY($1::uuid[])`, array); err == nil {
			for rows.Next() {
				var questionID, optionID string
				if rows.Scan(&questionID, &optionID) == nil {
					correctByQuestion[questionID] = optionID
				}
			}
			rows.Close()
		}
	}
	paths := []string{}
	for _, question := range questions {
		if question.RawImageURL != "" {
			paths = append(paths, question.RawImageURL)
		}
		for _, option := range optionsByQuestion[question.ID] {
			if option.RawImageURL != "" {
				paths = append(paths, option.RawImageURL)
			}
		}
	}
	signed := s.signQuestionImages(ctx, paths)

	questionViews := []map[string]any{}
	searchItems := []map[string]any{}
	for index, question := range questions {
		optionViews := []map[string]any{}
		for _, option := range optionsByQuestion[question.ID] {
			var imagePathValue, imageURLValue any
			if option.RawImageURL != "" {
				imagePathValue = option.RawImageURL
				if url := signed[option.RawImageURL]; url != "" {
					imageURLValue = url
				} else {
					imageURLValue = nil
				}
			}
			optionViews = append(optionViews, map[string]any{
				"id": option.ID, "text": option.Text, "position": option.Position,
				"imagePath": imagePathValue, "imageUrl": imageURLValue,
			})
		}
		var imagePathValue, imageURLValue any
		if question.RawImageURL != "" {
			imagePathValue = question.RawImageURL
			if url := signed[question.RawImageURL]; url != "" {
				imageURLValue = url
			} else {
				imageURLValue = nil
			}
		}
		var cancelledValue any
		if question.CancelledAt != nil {
			cancelledValue = formatTime(question.CancelledAt)
		}
		correctValue := any(nil)
		if value, ok := correctByQuestion[question.ID]; ok {
			correctValue = value
		}
		questionViews = append(questionViews, map[string]any{
			"id": question.ID, "text": question.Text, "points": question.Points,
			"position": question.Position, "imagePath": imagePathValue, "imageUrl": imageURLValue,
			"cancelled_at": cancelledValue, "options": optionViews, "correctOptionId": correctValue,
		})
		searchItems = append(searchItems, map[string]any{"id": question.ID, "number": index + 1, "text": question.Text})
	}

	classStudents := []map[string]any{}
	studentRows, _ := s.db.Pool.Query(ctx, `
		SELECT p.id::text, COALESCE(p.full_name, ''), COALESCE(p.student_id, ''), COALESCE(p.email, '')
		FROM public.enrollments e JOIN public.profiles p ON p.id = e.student_id
		WHERE e.class_id = $1::uuid
		ORDER BY COALESCE(p.full_name, p.email, ''), p.student_id NULLS LAST`, classIDValue)
	if studentRows != nil {
		for studentRows.Next() {
			var id, fullName, studentID, email string
			if studentRows.Scan(&id, &fullName, &studentID, &email) == nil {
				classStudents = append(classStudents, map[string]any{
					"id": id, "fullName": fullName, "studentId": studentID, "email": email,
				})
			}
		}
		studentRows.Close()
	}
	selectedStudentIDs := []string{}
	selectedRows, _ := s.db.Pool.Query(ctx, `SELECT student_id::text FROM quiz_students WHERE quiz_id = $1::uuid`, quizID)
	if selectedRows != nil {
		for selectedRows.Next() {
			var id string
			if selectedRows.Scan(&id) == nil {
				selectedStudentIDs = append(selectedStudentIDs, id)
			}
		}
		selectedRows.Close()
	}
	var attemptsCount, activeAttemptsCount int
	_ = s.db.Pool.QueryRow(ctx, `SELECT count(*)::int FROM attempts WHERE quiz_id = $1::uuid`, quizID).Scan(&attemptsCount)
	_ = s.db.Pool.QueryRow(ctx, `SELECT count(*)::int FROM attempts WHERE quiz_id = $1::uuid AND submitted_at IS NULL AND ends_at > NOW()`, quizID).Scan(&activeAttemptsCount)

	importSources := []map[string]any{}
	importRows, err := s.db.Pool.Query(ctx, `
		SELECT q.id::text, q.title, q.class_id::text, c.name
		FROM quizzes q JOIN classes c ON c.id = q.class_id
		WHERE q.id <> $1::uuid AND (
			c.instructor_id = $2::uuid OR EXISTS (
				SELECT 1 FROM class_instructors ci WHERE ci.class_id = c.id AND ci.instructor_id = $2::uuid
			)
		)
		ORDER BY q.created_at DESC LIMIT 20`, quizID, sess.ID)
	if err == nil {
		for importRows.Next() {
			var id, sourceTitle, sourceClassID, sourceClassName string
			if importRows.Scan(&id, &sourceTitle, &sourceClassID, &sourceClassName) == nil {
				sourceQuestions := []map[string]any{}
				if sq, err := s.db.Pool.Query(ctx, `SELECT id::text, COALESCE(text, ''), points::float FROM questions WHERE quiz_id = $1::uuid ORDER BY position ASC, id ASC`, id); err == nil {
					for sq.Next() {
						var qid, qtext string
						var qpoints float64
						if sq.Scan(&qid, &qtext, &qpoints) == nil {
							sourceQuestions = append(sourceQuestions, map[string]any{"id": qid, "text": qtext, "points": qpoints})
						}
					}
					sq.Close()
				}
				importSources = append(importSources, map[string]any{
					"id": id, "title": sourceTitle, "classId": sourceClassID, "className": sourceClassName,
					"questions": sourceQuestions,
				})
			}
		}
		importRows.Close()
	}

	audienceValue := "class"
	if audience == "selected" {
		audienceValue = "selected"
	}
	gradeReleaseValue := "immediate"
	if gradeRelease == "manual" {
		gradeReleaseValue = "manual"
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"quiz": map[string]any{
			"id": quizID, "class_id": classIDValue, "title": title, "start_at": formatTime(&startAt),
			"join_window_minutes": joinWindow, "duration_minutes": duration,
			"shuffle_questions": shuffleQuestions, "shuffle_options": shuffleOptions,
			"one_per_page": onePerPage, "show_answers_to_students": showAnswers,
			"status": status, "grade_release": gradeRelease, "audience": audienceValue,
		},
		"className": className, "questions": questionViews, "searchItems": searchItems,
		"classStudents": classStudents, "selectedStudentIds": selectedStudentIDs,
		"hasAttempts": attemptsCount > 0, "canEditQuiz": attemptsCount == 0,
		"hasActiveAttempts": activeAttemptsCount > 0, "importSources": importSources,
		"settingsInitial": map[string]any{
			"title": title, "startAt": formatTime(&startAt), "durationMinutes": duration,
			"joinWindowMinutes": joinWindow, "shuffleQuestions": shuffleQuestions,
			"shuffleOptions": shuffleOptions, "onePerPage": onePerPage,
			"gradeRelease": gradeReleaseValue, "audience": audienceValue,
			"selectedStudentIds": selectedStudentIDs,
		},
	})
}

func (s *Server) handleInstructorQuizResults(w http.ResponseWriter, r *http.Request, sess *Session) {
	quizID := r.PathValue("quizId")
	if !isUUID(quizID) {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	ctx := r.Context()
	allowed, err := s.canManageQuiz(ctx, quizID, sess.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load results.")
		return
	}
	if !allowed {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	var classID, title, status, gradeRelease string
	var startAt time.Time
	var releasedAt *time.Time
	var duration, joinWindow int
	var showAnswers bool
	err = s.db.Pool.QueryRow(ctx, `
		SELECT class_id::text, title, start_at, duration_minutes, join_window_minutes, status,
		       grade_release, grades_released_at, COALESCE(show_answers_to_students, false)
		FROM quizzes WHERE id = $1::uuid LIMIT 1`, quizID).Scan(
		&classID, &title, &startAt, &duration, &joinWindow, &status, &gradeRelease, &releasedAt, &showAnswers)
	if err != nil {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	var className string
	_ = s.db.Pool.QueryRow(ctx, `SELECT name FROM classes WHERE id = $1::uuid LIMIT 1`, classID).Scan(&className)

	var analyticsRaw []byte
	err = s.db.WithUser(ctx, sess.ID, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT public.get_instructor_quiz_analytics($1::uuid)`, quizID).Scan(&analyticsRaw)
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load quiz analytics.")
		return
	}
	var analytics any
	if json.Unmarshal(analyticsRaw, &analytics) != nil {
		analytics = map[string]any{}
	}

	search := strings.TrimSpace(r.URL.Query().Get("search"))
	if len([]rune(search)) > 100 {
		search = string([]rune(search)[:100])
	}
	const pageSize = 10
	requestedPage := parsePageParam(r, "page")
	var searchValue any
	if search != "" {
		searchValue = search
	}
	var totalCount int
	err = s.db.WithUser(ctx, sess.ID, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT public.count_instructor_quiz_attempts($1::uuid, $2::text)::int`, quizID, searchValue).Scan(&totalCount)
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load attempts.")
		return
	}
	pageCount := int(math.Ceil(float64(totalCount) / float64(pageSize)))
	if pageCount < 1 {
		pageCount = 1
	}
	currentPage := requestedPage
	if currentPage > pageCount {
		currentPage = pageCount
	}
	var pageData []byte
	err = s.db.WithUser(ctx, sess.ID, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `
			SELECT COALESCE(json_agg(row_to_json(t)), '[]'::json)
			FROM (SELECT * FROM public.get_instructor_quiz_attempt_page($1::uuid, $2::text, $3::integer)) t`,
			quizID, searchValue, currentPage).Scan(&pageData)
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load attempts.")
		return
	}
	var rawAttempts []map[string]any
	_ = json.Unmarshal(pageData, &rawAttempts)
	attempts := make([]map[string]any, 0, len(rawAttempts))
	for _, row := range rawAttempts {
		attemptID, _ := row["attempt_id"].(string)
		studentUserID, _ := row["student_user_id"].(string)
		extraValue, _ := row["extra_minutes"].(float64)
		attempts = append(attempts, map[string]any{
			"id": attemptID, "student_id": studentUserID,
			"started_at": row["started_at"], "ends_at": row["ends_at"],
			"extra_minutes": int(extraValue), "submitted_at": row["submitted_at"],
			"score": row["score"],
			"student": map[string]any{
				"full_name": row["full_name"], "student_id": row["student_identifier"],
			},
		})
	}

	var releasedValue any
	if releasedAt != nil {
		releasedValue = formatTime(releasedAt)
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"quiz": map[string]any{
			"id": quizID, "class_id": classID, "title": title, "start_at": formatTime(&startAt),
			"duration_minutes": duration, "join_window_minutes": joinWindow, "status": status,
			"grade_release": gradeRelease, "grades_released_at": releasedValue,
			"show_answers_to_students": showAnswers,
		},
		"className": className, "analytics": analytics, "attempts": attempts,
		"totalCount": totalCount, "currentPage": currentPage, "pageCount": pageCount,
		"search": search, "pageSize": pageSize,
	})
}

func (s *Server) handleInstructorReview(w http.ResponseWriter, r *http.Request, sess *Session) {
	quizID := r.PathValue("quizId")
	attemptID := r.PathValue("attemptId")
	if !isUUID(quizID) || !isUUID(attemptID) {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	ctx := r.Context()
	allowed, err := s.canManageQuiz(ctx, quizID, sess.ID)
	if err != nil || !allowed {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	var quizTitle string
	var shuffleOptions bool
	if err := s.db.Pool.QueryRow(ctx, `SELECT title, COALESCE(shuffle_options, false) FROM quizzes WHERE id = $1::uuid LIMIT 1`, quizID).Scan(&quizTitle, &shuffleOptions); err != nil {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	var studentID string
	var startedAt, endsAt time.Time
	var extraMinutes, shuffleSeed int
	var submittedAt *time.Time
	var score *float64
	err = s.db.Pool.QueryRow(ctx, `
		SELECT student_id::text, started_at, ends_at, COALESCE(extra_minutes, 0), submitted_at,
		       score::float, COALESCE(shuffle_seed, 0)
		FROM attempts WHERE id = $1::uuid AND quiz_id = $2::uuid LIMIT 1`, attemptID, quizID).Scan(
		&studentID, &startedAt, &endsAt, &extraMinutes, &submittedAt, &score, &shuffleSeed)
	if err != nil {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	var fullName, studentIdentifier *string
	_ = s.db.Pool.QueryRow(ctx, `SELECT full_name, student_id FROM profiles WHERE id = $1::uuid LIMIT 1`, studentID).Scan(&fullName, &studentIdentifier)

	type optionItem struct {
		ID          string
		QuestionID  string
		Text        string
		Position    int
		RawImageURL string
	}
	type questionItem struct {
		ID          string
		Text        string
		Points      float64
		Position    int
		RawImageURL string
		CancelledAt *time.Time
	}
	qRows, err := s.db.Pool.Query(ctx, `
		SELECT id::text, COALESCE(text, ''), points::float, position, COALESCE(image_url, ''), cancelled_at
		FROM questions WHERE quiz_id = $1::uuid ORDER BY position`, quizID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load attempt review.")
		return
	}
	questions := []questionItem{}
	for qRows.Next() {
		var item questionItem
		if qRows.Scan(&item.ID, &item.Text, &item.Points, &item.Position, &item.RawImageURL, &item.CancelledAt) == nil {
			questions = append(questions, item)
		}
	}
	qRows.Close()
	questionIDs := make([]string, 0, len(questions))
	for _, question := range questions {
		questionIDs = append(questionIDs, question.ID)
	}
	optionsByQuestion := map[string][]optionItem{}
	correctByQuestion := map[string]string{}
	answerByQuestion := map[string]string{}
	paths := []string{}
	if len(questionIDs) > 0 {
		array := uuidArray(questionIDs)
		if rows, err := s.db.Pool.Query(ctx, `
			SELECT id::text, question_id::text, COALESCE(text, ''), position, COALESCE(image_url, '')
			FROM options WHERE question_id = ANY($1::uuid[]) ORDER BY position, id`, array); err == nil {
			for rows.Next() {
				var item optionItem
				if rows.Scan(&item.ID, &item.QuestionID, &item.Text, &item.Position, &item.RawImageURL) == nil {
					optionsByQuestion[item.QuestionID] = append(optionsByQuestion[item.QuestionID], item)
				}
			}
			rows.Close()
		}
		if rows, err := s.db.Pool.Query(ctx, `SELECT question_id::text, option_id::text FROM correct_options WHERE question_id = ANY($1::uuid[])`, array); err == nil {
			for rows.Next() {
				var qid, oid string
				if rows.Scan(&qid, &oid) == nil {
					correctByQuestion[qid] = oid
				}
			}
			rows.Close()
		}
		if rows, err := s.db.Pool.Query(ctx, `SELECT question_id::text, option_id::text FROM answers WHERE attempt_id = $1::uuid AND question_id = ANY($2::uuid[])`, attemptID, array); err == nil {
			for rows.Next() {
				var qid, oid string
				if rows.Scan(&qid, &oid) == nil {
					answerByQuestion[qid] = oid
				}
			}
			rows.Close()
		}
	}
	totalPoints := 0.0
	questionViews := []map[string]any{}
	for _, question := range questions {
		if question.CancelledAt == nil {
			totalPoints += question.Points
		}
		if question.RawImageURL != "" {
			paths = append(paths, question.RawImageURL)
		}
		for _, option := range optionsByQuestion[question.ID] {
			if option.RawImageURL != "" {
				paths = append(paths, option.RawImageURL)
			}
		}
	}
	signed := s.signQuestionImages(ctx, paths)
	for _, question := range questions {
		optionViews := []map[string]any{}
		for _, option := range optionsByQuestion[question.ID] {
			imageURL := ""
			if option.RawImageURL != "" {
				imageURL = signed[option.RawImageURL]
			}
			optionViews = append(optionViews, map[string]any{
				"id": option.ID, "text": option.Text, "position": option.Position, "image_url": imageURL,
			})
		}
		questionImage := ""
		if question.RawImageURL != "" {
			questionImage = signed[question.RawImageURL]
		}
		var cancelledValue any
		if question.CancelledAt != nil {
			cancelledValue = formatTime(question.CancelledAt)
		}
		correctValue := any(nil)
		if value, ok := correctByQuestion[question.ID]; ok {
			correctValue = value
		}
		chosenValue := any(nil)
		if value, ok := answerByQuestion[question.ID]; ok {
			chosenValue = value
		}
		questionViews = append(questionViews, map[string]any{
			"id": question.ID, "text": question.Text, "points": question.Points, "position": question.Position,
			"cancelled_at": cancelledValue, "imageUrl": questionImage, "options": optionViews,
			"correct_option_id": correctValue, "chosen_option_id": chosenValue,
		})
	}

	events := []map[string]any{}
	eventRows, _ := s.db.Pool.Query(ctx, `
		SELECT id::text, type, details::text, created_at FROM events
		WHERE attempt_id = $1::uuid ORDER BY created_at DESC, id DESC LIMIT 500`, attemptID)
	if eventRows != nil {
		for eventRows.Next() {
			var id, eventType, details string
			var createdAt time.Time
			if eventRows.Scan(&id, &eventType, &details, &createdAt) == nil {
				events = append(events, map[string]any{
					"id": id, "type": eventType, "details": json.RawMessage(details),
					"created_at": formatTime(&createdAt),
				})
			}
		}
		eventRows.Close()
	}

	var submittedValue any
	if submittedAt != nil {
		submittedValue = formatTime(submittedAt)
	}
	var fullNameValue, identifierValue any
	if fullName != nil {
		fullNameValue = *fullName
	}
	if studentIdentifier != nil {
		identifierValue = *studentIdentifier
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"quiz": map[string]any{"id": quizID, "title": quizTitle, "shuffle_options": shuffleOptions},
		"attempt": map[string]any{
			"id": attemptID, "student_id": studentID, "started_at": formatTime(&startedAt),
			"ends_at": formatTime(&endsAt), "extra_minutes": extraMinutes,
			"submitted_at": submittedValue, "score": score, "shuffle_seed": shuffleSeed,
		},
		"student":   map[string]any{"full_name": fullNameValue, "student_id": identifierValue},
		"questions": questionViews, "events": events, "totalPoints": totalPoints,
	})
}
