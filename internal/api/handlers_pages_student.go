package api

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

func parsePageParam(r *http.Request, name string) int {
	value, err := strconv.Atoi(strings.TrimSpace(r.URL.Query().Get(name)))
	if err != nil || value < 1 {
		return 1
	}
	return value
}

func levelFromXP(xp float64) int {
	if xp < 0 {
		xp = 0
	}
	return int(math.Floor(math.Sqrt(math.Floor(xp)/50))) + 1
}

type studentClassRow struct {
	ID             string `json:"id"`
	Name           string `json:"name"`
	Background     string `json:"background"`
	JoinCode       string `json:"join_code"`
	StudentCount   int    `json:"student_count"`
	QuizCount      int    `json:"quiz_count"`
	JoinedAt       string `json:"joined_at"`
	InstructorName string `json:"instructor_name"`
	InstructorID   string `json:"instructor_id"`
	CreatedAt      string `json:"created_at"`
}

func (s *Server) studentClasses(ctx context.Context, userID string) ([]studentClassRow, error) {
	rows, err := s.db.Pool.Query(ctx, `
		SELECT c.id::text, c.name, COALESCE(c.background, 'emerald'), c.join_code,
			(SELECT count(*)::int FROM enrollments e2 WHERE e2.class_id = c.id) AS student_count,
			(SELECT count(*)::int FROM quizzes q WHERE q.class_id = c.id AND q.status = 'published') AS quiz_count,
			e.joined_at, c.created_at,
			COALESCE(ip.full_name, ''), c.instructor_id::text
		FROM enrollments e
		JOIN classes c ON c.id = e.class_id
		LEFT JOIN profiles ip ON ip.id = c.instructor_id
		WHERE e.student_id = $1::uuid
		ORDER BY e.joined_at DESC`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	classes := []studentClassRow{}
	for rows.Next() {
		var item studentClassRow
		var joinedAt time.Time
		var createdAt time.Time
		if err := rows.Scan(&item.ID, &item.Name, &item.Background, &item.JoinCode, &item.StudentCount, &item.QuizCount, &joinedAt, &createdAt, &item.InstructorName, &item.InstructorID); err != nil {
			return nil, err
		}
		item.JoinedAt = formatTime(&joinedAt)
		item.CreatedAt = formatTime(&createdAt)
		classes = append(classes, item)
	}
	return classes, rows.Err()
}

func (s *Server) handleStudentOverview(w http.ResponseWriter, r *http.Request, sess *Session) {
	ctx := r.Context()
	classes, err := s.studentClasses(ctx, sess.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load your dashboard.")
		return
	}
	rows, err := s.db.Pool.Query(ctx, `
		SELECT q.id::text, q.title, q.start_at, q.duration_minutes, q.class_id::text, COALESCE(c.name, 'Class')
		FROM quizzes q
		JOIN classes c ON c.id = q.class_id
		WHERE q.class_id IN (SELECT class_id FROM enrollments WHERE student_id = $1::uuid)
			AND q.status = 'published'
			AND q.start_at >= now()
			AND (COALESCE(q.audience, 'class') = 'class' OR EXISTS (
				SELECT 1 FROM quiz_students qs WHERE qs.quiz_id = q.id AND qs.student_id = $1::uuid
			))
		ORDER BY q.start_at ASC
		LIMIT 4`, sess.ID)
	upcoming := []map[string]any{}
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var id, title, classID, className string
			var startAt time.Time
			var duration int
			if err := rows.Scan(&id, &title, &startAt, &duration, &classID, &className); err != nil {
				continue
			}
			upcoming = append(upcoming, map[string]any{
				"id": id, "title": title, "start_at": formatTime(&startAt),
				"duration_minutes": duration, "class_id": classID, "class_name": className,
			})
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"classCount": len(classes),
		"upcoming":   upcoming,
		"xp":         sess.XP,
		"serverTime": time.Now().UTC().Format(time.RFC3339Nano),
	})
}

func (s *Server) handleStudentClasses(w http.ResponseWriter, r *http.Request, sess *Session) {
	classes, err := s.studentClasses(r.Context(), sess.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load your classes.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"classes": classes})
}

func requirementsObject(req classRequirements) map[string]any {
	minValue := any(nil)
	if req.StudentIDMin != nil {
		minValue = *req.StudentIDMin
	}
	maxValue := any(nil)
	if req.StudentIDMax != nil {
		maxValue = *req.StudentIDMax
	}
	fieldDefs := req.FieldDefs
	if fieldDefs == nil {
		fieldDefs = []requirementField{}
	}
	domains := req.EmailDomains
	if domains == nil {
		domains = []string{}
	}
	return map[string]any{
		"fieldDefs":     fieldDefs,
		"fields":        req.FieldLabels(),
		"fieldTypes":    req.FieldTypes(),
		"emailDomains":  domains,
		"studentIdMin":  minValue,
		"studentIdMax":  maxValue,
	}
}

func (s *Server) handleStudentClassDetail(w http.ResponseWriter, r *http.Request, sess *Session) {
	classID := r.PathValue("classId")
	if !isUUID(classID) {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	ctx := r.Context()
	data, err := s.queryUserJSON(ctx, sess.ID, `SELECT public.get_student_class_details($1::uuid)`, classID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load this class.")
		return
	}
	var details map[string]any
	if len(data) == 0 || string(data) == "null" || json.Unmarshal(data, &details) != nil || details == nil {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	var requiredFields, domainsJSON, background, extraInfo string
	var minID, maxID int
	err = s.db.Pool.QueryRow(ctx, `
		SELECT COALESCE(required_fields::text, '[]'), COALESCE(allowed_email_domains::text, '[]'),
		       COALESCE(student_id_min, -1)::int, COALESCE(student_id_max, -1)::int,
		       COALESCE(background, 'emerald')
		FROM classes WHERE id = $1::uuid LIMIT 1`, classID).Scan(&requiredFields, &domainsJSON, &minID, &maxID, &background)
	if err != nil {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	_ = s.db.Pool.QueryRow(ctx, `
		SELECT COALESCE(extra_info::text, '{}') FROM enrollments
		WHERE class_id = $1::uuid AND student_id = $2::uuid LIMIT 1`, classID, sess.ID).Scan(&extraInfo)
	req := requirementsFromDB(requiredFields, domainsJSON, minID, maxID)
	details["background"] = background
	details["requirements"] = requirementsObject(req)
	extra := map[string]any{}
	_ = json.Unmarshal([]byte(extraInfo), &extra)
	if extra == nil {
		extra = map[string]any{}
	}
	details["extra_info"] = extra
	if instructors, ok := details["instructors"].([]any); ok {
		for _, item := range instructors {
			instructor, ok := item.(map[string]any)
			if !ok {
				continue
			}
			id, _ := instructor["id"].(string)
			var avatarPath string
			_ = s.db.Pool.QueryRow(ctx, `SELECT COALESCE(avatar_url, '') FROM profiles WHERE id = $1::uuid`, id).Scan(&avatarPath)
			if avatarPath != "" {
				if url := s.signAvatar(ctx, avatarPath); url != "" {
					instructor["avatarUrl"] = url
				} else {
					instructor["avatarUrl"] = nil
				}
			} else {
				instructor["avatarUrl"] = nil
			}
		}
	}
	writeJSON(w, http.StatusOK, details)
}

func (s *Server) studentQuizzesData(ctx context.Context, userID string, now time.Time) ([]map[string]any, map[string]string, error) {
	rows, err := s.db.Pool.Query(ctx, `
		SELECT q.id::text, q.class_id::text, q.title, q.start_at, q.duration_minutes,
		       q.join_window_minutes, q.status, q.audience,
		       a.id::text, a.ends_at, a.submitted_at, COALESCE(c.name, 'Class')
		FROM quizzes q
		JOIN classes c ON c.id = q.class_id
		LEFT JOIN attempts a ON a.quiz_id = q.id AND a.student_id = $1::uuid
		WHERE q.class_id IN (SELECT class_id FROM enrollments WHERE student_id = $1::uuid)
			AND q.status IN ('published', 'cancelled')
			AND (COALESCE(q.audience, 'class') = 'class' OR EXISTS (
				SELECT 1 FROM quiz_students qs WHERE qs.quiz_id = q.id AND qs.student_id = $1::uuid
			))
		ORDER BY q.start_at ASC
		LIMIT 500`, userID)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()
	quizzes := []map[string]any{}
	classNames := map[string]string{}
	for rows.Next() {
		var id, classID, title, quizStatus, audience, className string
		var startAt time.Time
		var duration, joinWindow int
		var attemptID *string
		var endsAt *time.Time
		var submittedAt *time.Time
		if err := rows.Scan(&id, &classID, &title, &startAt, &duration, &joinWindow, &quizStatus, &audience, &attemptID, &endsAt, &submittedAt, &className); err != nil {
			return nil, nil, err
		}
		classNames[classID] = className
		status := "upcoming"
		switch {
		case quizStatus == "cancelled":
			status = "cancelled"
		case submittedAt != nil || (attemptID != nil && endsAt != nil && !endsAt.After(now)):
			status = "finished"
		case attemptID != nil:
			status = "in_progress"
		default:
			startMs := startAt
			joinEnds := startMs.Add(time.Duration(joinWindow) * time.Minute)
			if now.Before(startMs) {
				status = "upcoming"
			} else if now.Before(joinEnds) {
				status = "in_progress"
			} else {
				status = "finished"
			}
		}
		if audience != "selected" {
			audience = "class"
		}
		quizzes = append(quizzes, map[string]any{
			"id": id, "class_id": classID, "title": title, "start_at": formatTime(&startAt),
			"duration_minutes": duration, "status": status, "audience": audience,
		})
	}
	return quizzes, classNames, rows.Err()
}

func (s *Server) handleStudentQuizzes(w http.ResponseWriter, r *http.Request, sess *Session) {
	ctx := r.Context()
	quizzes, classNames, err := s.studentQuizzesData(ctx, sess.ID, time.Now().UTC())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load your quizzes.")
		return
	}
	upcoming := []map[string]any{}
	past := []map[string]any{}
	for _, quiz := range quizzes {
		status, _ := quiz["status"].(string)
		if status == "upcoming" || status == "in_progress" {
			upcoming = append(upcoming, quiz)
		} else {
			past = append(past, quiz)
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"upcomingQuizzes": upcoming,
		"pastQuizzes":     past,
		"classNameById":   classNames,
	})
}

func (s *Server) handleStudentResults(w http.ResponseWriter, r *http.Request, sess *Session) {
	ctx := r.Context()
	const pageSize = 10
	requestedPage := parsePageParam(r, "page")
	var totalCount int
	if err := s.db.Pool.QueryRow(ctx, `SELECT count(*)::int FROM attempts WHERE student_id = $1::uuid`, sess.ID).Scan(&totalCount); err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load your results.")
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

	type attemptItem struct {
		ID          string
		QuizID      string
		StartedAt   time.Time
		SubmittedAt *time.Time
		Score       *float64
	}
	rows, err := s.db.Pool.Query(ctx, `
		SELECT id::text, quiz_id::text, started_at, submitted_at, score::float
		FROM attempts WHERE student_id = $1::uuid
		ORDER BY started_at DESC, id
		LIMIT $2 OFFSET $3`, sess.ID, pageSize, (currentPage-1)*pageSize)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load your results.")
		return
	}
	items := []attemptItem{}
	for rows.Next() {
		var item attemptItem
		if err := rows.Scan(&item.ID, &item.QuizID, &item.StartedAt, &item.SubmittedAt, &item.Score); err != nil {
			rows.Close()
			writeError(w, http.StatusInternalServerError, "Could not load your results.")
			return
		}
		items = append(items, item)
	}
	rows.Close()

	quizCache := map[string]map[string]any{}
	classNames := map[string]string{}
	history := []map[string]any{}
	quizIDsSeen := map[string]bool{}
	quizIDs := []string{}
	for _, item := range items {
		if !quizIDsSeen[item.QuizID] {
			quizIDsSeen[item.QuizID] = true
			quizIDs = append(quizIDs, item.QuizID)
		}
	}
	if len(quizIDs) > 0 {
		quizRows, err := s.db.Pool.Query(ctx, `
			SELECT q.id::text, q.class_id::text, q.title, q.start_at, q.duration_minutes,
			       q.grade_release, q.grades_released_at,
			       COALESCE((SELECT sum(qu.points) FROM questions qu WHERE qu.quiz_id = q.id AND qu.cancelled_at IS NULL), 0)::float AS total_points,
			       COALESCE(c.name, 'Class')
			FROM quizzes q LEFT JOIN classes c ON c.id = q.class_id
			WHERE q.id = ANY($1::uuid[])`, uuidArray(quizIDs))
		if err == nil {
			for quizRows.Next() {
				var id, classID, title, gradeRelease, className string
				var startAt time.Time
				var duration int
				var releasedAt *time.Time
				var totalPoints float64
				if err := quizRows.Scan(&id, &classID, &title, &startAt, &duration, &gradeRelease, &releasedAt, &totalPoints, &className); err != nil {
					continue
				}
				var releasedValue any
				if releasedAt != nil {
					releasedValue = formatTime(releasedAt)
				}
				quizCache[id] = map[string]any{
					"id": id, "class_id": classID, "title": title, "start_at": formatTime(&startAt),
					"duration_minutes": duration, "grade_release": gradeRelease,
					"grades_released_at": releasedValue, "totalPoints": totalPoints,
				}
				classNames[classID] = className
			}
			quizRows.Close()
		}
	}
	for _, item := range items {
		quiz, hasQuiz := quizCache[item.QuizID]
		gradeVisible := false
		totalPoints := 0.0
		if hasQuiz {
			gradeRelease, _ := quiz["grade_release"].(string)
			released := quiz["grades_released_at"] != nil
			gradeVisible = gradeRelease == "immediate" || released
			totalPoints, _ = quiz["totalPoints"].(float64)
		}
		var scoreValue any
		if item.Score != nil && gradeVisible {
			scoreValue = *item.Score
		}
		var quizValue any
		if hasQuiz {
			quizValue = quiz
		}
		var submittedValue any
		if item.SubmittedAt != nil {
			submittedValue = formatTime(item.SubmittedAt)
		}
		history = append(history, map[string]any{
			"id": item.ID, "quiz_id": item.QuizID, "started_at": formatTime(&item.StartedAt),
			"submitted_at": submittedValue, "score": scoreValue, "scoreVisible": gradeVisible,
			"totalPoints": totalPoints, "quiz": quizValue,
		})
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"history": history, "totalCount": totalCount, "currentPage": currentPage,
		"pageCount": pageCount, "pageSize": pageSize, "classNameById": classNames,
	})
}

func (s *Server) handleStudentResultDetail(w http.ResponseWriter, r *http.Request, sess *Session) {
	attemptID := r.PathValue("attemptId")
	if !isUUID(attemptID) {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	ctx := r.Context()
	var quizID string
	var startedAt, endsAt time.Time
	var submittedAt *time.Time
	var score *float64
	var shuffleSeed int64
	var shuffleOptions bool
	err := s.db.Pool.QueryRow(ctx, `
		SELECT a.quiz_id::text, a.started_at, a.ends_at, a.submitted_at, a.score::float,
		       COALESCE(a.shuffle_seed, 0), COALESCE(q.shuffle_options, false)
		FROM attempts a JOIN quizzes q ON q.id = a.quiz_id
		WHERE a.id = $1::uuid AND a.student_id = $2::uuid LIMIT 1`, attemptID, sess.ID).Scan(
		&quizID, &startedAt, &endsAt, &submittedAt, &score, &shuffleSeed, &shuffleOptions)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load this result.")
		return
	}
	var title, gradeRelease string
	var releasedAt *time.Time
	var showAnswers bool
	if err := s.db.Pool.QueryRow(ctx, `
		SELECT title, grade_release, grades_released_at, COALESCE(show_answers_to_students, false)
		FROM quizzes WHERE id = $1::uuid LIMIT 1`, quizID).Scan(&title, &gradeRelease, &releasedAt, &showAnswers); err != nil {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}

	var existingComplaint any
	var complaintID, complaintStatus string
	if err := s.db.Pool.QueryRow(ctx, `
		SELECT id::text, status FROM complaints
		WHERE student_id = $1::uuid AND quiz_id = $2::uuid
		ORDER BY created_at DESC LIMIT 1`, sess.ID, quizID).Scan(&complaintID, &complaintStatus); err == nil {
		if complaintStatus != "closed" {
			complaintStatus = "open"
		}
		existingComplaint = map[string]any{"id": complaintID, "status": complaintStatus}
	}

	type questionRow struct {
		ID          string
		Text        string
		Points      float64
		Position    int
		ImageURL    string
		CancelledAt *time.Time
	}
	qRows, err := s.db.Pool.Query(ctx, `
		SELECT id::text, COALESCE(text, ''), points::float, position, COALESCE(image_url, ''), cancelled_at
		FROM questions WHERE quiz_id = $1::uuid ORDER BY position, id`, quizID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load this result.")
		return
	}
	questions := []questionRow{}
	for qRows.Next() {
		var item questionRow
		if err := qRows.Scan(&item.ID, &item.Text, &item.Points, &item.Position, &item.ImageURL, &item.CancelledAt); err != nil {
			qRows.Close()
			writeError(w, http.StatusInternalServerError, "Could not load this result.")
			return
		}
		questions = append(questions, item)
	}
	qRows.Close()

	totalPoints := 0.0
	for _, question := range questions {
		if question.CancelledAt == nil {
			totalPoints += question.Points
		}
	}
	gradeVisible := gradeRelease == "immediate" || releasedAt != nil
	canShowReview := submittedAt != nil && gradeVisible && showAnswers
	var scoreValue, percentageValue, phiValue any
	if gradeVisible && score != nil {
		scoreValue = *score
		if totalPoints > 0 {
			percentageValue = (*score / totalPoints) * 100
		}
		rounded := math.Max(0, math.Round(*score))
		phiValue = rounded*10 + 20
	}

	reviewQuestions := []map[string]any{}
	if canShowReview && len(questions) > 0 {
		questionIDs := make([]string, 0, len(questions))
		for _, question := range questions {
			questionIDs = append(questionIDs, question.ID)
		}
		idsArray := uuidArray(questionIDs)
		type optionRow struct {
			ID         string
			QuestionID string
			Text       string
			ImageURL   string
			Position   int
		}
		optionsByQuestion := map[string][]optionRow{}
		optRows, err := s.db.Pool.Query(ctx, `
			SELECT id::text, question_id::text, COALESCE(text, ''), COALESCE(image_url, ''), position
			FROM options WHERE question_id = ANY($1::uuid[]) ORDER BY position, id`, idsArray)
		if err == nil {
			for optRows.Next() {
				var option optionRow
				if err := optRows.Scan(&option.ID, &option.QuestionID, &option.Text, &option.ImageURL, &option.Position); err == nil {
					optionsByQuestion[option.QuestionID] = append(optionsByQuestion[option.QuestionID], option)
				}
			}
			optRows.Close()
		}
		correctByQuestion := map[string]string{}
		if rows, err := s.db.Pool.Query(ctx, `SELECT question_id::text, option_id::text FROM correct_options WHERE question_id = ANY($1::uuid[])`, idsArray); err == nil {
			for rows.Next() {
				var questionID, optionID string
				if rows.Scan(&questionID, &optionID) == nil {
					correctByQuestion[questionID] = optionID
				}
			}
			rows.Close()
		}
		answerByQuestion := map[string]string{}
		if rows, err := s.db.Pool.Query(ctx, `SELECT question_id::text, option_id::text FROM answers WHERE attempt_id = $1::uuid AND question_id = ANY($2::uuid[])`, attemptID, idsArray); err == nil {
			for rows.Next() {
				var questionID, optionID string
				if rows.Scan(&questionID, &optionID) == nil {
					answerByQuestion[questionID] = optionID
				}
			}
			rows.Close()
		}
		paths := []string{}
		for _, question := range questions {
			if question.ImageURL != "" {
				paths = append(paths, question.ImageURL)
			}
			for _, option := range optionsByQuestion[question.ID] {
				if option.ImageURL != "" {
					paths = append(paths, option.ImageURL)
				}
			}
		}
		signed := s.signQuestionImages(ctx, paths)
		for _, question := range questions {
			options := []map[string]any{}
			for _, option := range optionsByQuestion[question.ID] {
				imageURL := ""
				if option.ImageURL != "" {
					imageURL = signed[option.ImageURL]
				}
				options = append(options, map[string]any{
					"id": option.ID, "text": option.Text, "image_url": imageURL, "position": option.Position,
				})
			}
			questionImage := ""
			if question.ImageURL != "" {
				questionImage = signed[question.ImageURL]
			}
			cancelledValue := any(nil)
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
			reviewQuestions = append(reviewQuestions, map[string]any{
				"id": question.ID, "text": question.Text, "points": question.Points,
				"position": question.Position, "image_url": questionImage,
				"cancelled_at": cancelledValue, "options": options,
				"correct_option_id": correctValue, "chosen_option_id": chosenValue,
			})
		}
	}

	quizValue := map[string]any{
		"id": quizID, "title": title, "grade_release": gradeRelease,
		"grades_released_at": nil, "show_answers_to_students": showAnswers,
	}
	if releasedAt != nil {
		quizValue["grades_released_at"] = formatTime(releasedAt)
	}
	attemptValue := map[string]any{
		"id": attemptID, "quiz_id": quizID, "started_at": formatTime(&startedAt),
		"ends_at": formatTime(&endsAt), "submitted_at": nil, "score": scoreValue,
		"submitted": submittedAt != nil,
	}
	if submittedAt != nil {
		attemptValue["submitted_at"] = formatTime(submittedAt)
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"attempt": attemptValue, "quiz": quizValue, "totalPoints": totalPoints,
		"gradeVisible": gradeVisible, "showAnswers": showAnswers, "score": scoreValue,
		"percentage": percentageValue, "phiEarned": phiValue,
		"existingComplaint": existingComplaint, "canShowReview": canShowReview,
		"questions": reviewQuestions, "shuffle_seed": shuffleSeed, "shuffle_options": shuffleOptions,
	})
}

func (s *Server) handleStudentHistory(w http.ResponseWriter, r *http.Request, sess *Session) {
	s.handleStudentResults(w, r, sess)
}

func (s *Server) handleProfilePage(w http.ResponseWriter, r *http.Request, sess *Session) {
	writeJSON(w, http.StatusOK, map[string]any{
		"role":            sess.Role,
		"fullName":        sess.FullName,
		"studentId":       sess.StudentID,
		"userId":          sess.ID,
		"userEmail":       sess.Email,
		"initialAvatarPath": nullString(sess.AvatarURL),
		"initialAvatarUrl":  nullString(s.signAvatar(r.Context(), sess.AvatarURL)),
		"profileComplete": sess.ProfileComplete(),
	})
}

func (s *Server) handleSettingsPage(w http.ResponseWriter, r *http.Request, sess *Session) {
	preferences := map[string]bool{
		"quiz_published": true, "quiz_reminder": true, "quiz_submitted": false,
		"grade_released": true, "class_joined": false, "browser_push": false, "new_complaint": false,
	}
	var quizPublished, quizReminder, quizSubmitted, gradeReleased, classJoined, browserPush, newComplaint bool
	err := s.db.Pool.QueryRow(r.Context(), `
		SELECT quiz_published, quiz_reminder, quiz_submitted, grade_released,
		       class_joined, browser_push, new_complaint
		FROM public.notification_preferences WHERE user_id = $1::uuid LIMIT 1`, sess.ID).Scan(
		&quizPublished, &quizReminder, &quizSubmitted, &gradeReleased, &classJoined, &browserPush, &newComplaint)
	if err == nil {
		preferences = map[string]bool{
			"quiz_published": quizPublished, "quiz_reminder": quizReminder, "quiz_submitted": quizSubmitted,
			"grade_released": gradeReleased, "class_joined": classJoined, "browser_push": browserPush,
			"new_complaint": newComplaint,
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"role": sess.Role, "userEmail": sess.Email, "preferences": preferences,
	})
}

type leaderboardEntry struct {
	Rank          int     `json:"rank"`
	DisplayName   string  `json:"display_name"`
	XP            float64 `json:"xp"`
	Level         int     `json:"level"`
	AvatarURL     any     `json:"avatar_url"`
	IsCurrentUser bool    `json:"is_current_user"`
	UserID        string  `json:"user_id"`
}

func (s *Server) userClassIDs(ctx context.Context, userID string) ([]string, error) {
	rows, err := s.db.Pool.Query(ctx, `
		SELECT class_id::text FROM enrollments WHERE student_id = $1::uuid
		UNION
		SELECT id::text FROM classes WHERE instructor_id = $1::uuid
		UNION
		SELECT class_id::text FROM class_instructors WHERE instructor_id = $1::uuid`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	ids := []string{}
	for rows.Next() {
		var id string
		if rows.Scan(&id) == nil {
			ids = append(ids, id)
		}
	}
	return ids, rows.Err()
}

func (s *Server) sharedUserIDs(ctx context.Context, classIDs []string) ([]string, error) {
	if len(classIDs) == 0 {
		return []string{}, nil
	}
	array := uuidArray(classIDs)
	rows, err := s.db.Pool.Query(ctx, `
		SELECT student_id::text AS id FROM enrollments WHERE class_id = ANY($1::uuid[])
		UNION
		SELECT instructor_id::text AS id FROM classes WHERE id = ANY($1::uuid[])
		UNION
		SELECT instructor_id::text AS id FROM class_instructors WHERE class_id = ANY($1::uuid[])`, array)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	ids := []string{}
	for rows.Next() {
		var id string
		if rows.Scan(&id) == nil {
			ids = append(ids, id)
		}
	}
	return ids, rows.Err()
}

const sharedXPExists = `EXISTS (
	SELECT 1 FROM public.enrollments e WHERE e.student_id = a.student_id AND e.class_id = q.class_id
	UNION ALL
	SELECT 1 FROM public.classes c WHERE c.id = q.class_id AND c.instructor_id = a.student_id
	UNION ALL
	SELECT 1 FROM public.class_instructors ci WHERE ci.class_id = q.class_id AND ci.instructor_id = a.student_id
)`

func (s *Server) leaderboardEntries(ctx context.Context, userID string, limit, offset int) ([]leaderboardEntry, error) {
	entries := []leaderboardEntry{}
	if limit < 1 {
		limit = 1
	}
	if limit > 100 {
		limit = 100
	}
	if offset < 0 {
		offset = 0
	}
	classIDs, err := s.userClassIDs(ctx, userID)
	if err != nil || len(classIDs) == 0 {
		return entries, err
	}
	sharedIDs, err := s.sharedUserIDs(ctx, classIDs)
	if err != nil || len(sharedIDs) == 0 {
		return entries, err
	}
	classArray := uuidArray(classIDs)
	sharedArray := uuidArray(sharedIDs)
	rows, err := s.db.Pool.Query(ctx, `
		SELECT p.id::text, p.xp::float, COALESCE(p.avatar_url, ''), COALESCE(p.leaderboard_name, ''),
		       COALESCE(x.shared_xp, 0)::float
		FROM public.profiles p
		LEFT JOIN (
			SELECT a.student_id, COALESCE(SUM(a.xp_awarded), 0) AS shared_xp
			FROM public.attempts a
			JOIN public.quizzes q ON q.id = a.quiz_id
			WHERE a.student_id = ANY($1::uuid[])
				AND q.class_id = ANY($2::uuid[])
				AND a.xp_awarded_at IS NOT NULL
				AND `+sharedXPExists+`
			GROUP BY a.student_id
		) x ON x.student_id = p.id
		WHERE p.leaderboard_opt_in = true AND p.id = ANY($1::uuid[])
		ORDER BY shared_xp DESC, p.leaderboard_joined_at ASC NULLS LAST, p.id ASC
		LIMIT $3 OFFSET $4`, sharedArray, classArray, limit, offset)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	index := 0
	for rows.Next() {
		var id, avatarPath, name string
		var xp, sharedXP float64
		if err := rows.Scan(&id, &xp, &avatarPath, &name, &sharedXP); err != nil {
			return nil, err
		}
		displayName := strings.TrimSpace(name)
		if displayName == "" {
			displayName = "Anonymous Phi"
		}
		var avatarURL any
		if avatarPath != "" {
			if url := s.signAvatar(ctx, avatarPath); url != "" {
				avatarURL = url
			}
		}
		entries = append(entries, leaderboardEntry{
			Rank: offset + index + 1, DisplayName: displayName, XP: sharedXP,
			Level: levelFromXP(sharedXP), AvatarURL: avatarURL,
			IsCurrentUser: id == userID, UserID: id,
		})
		index++
	}
	return entries, rows.Err()
}

type leaderboardPayload struct {
	Entries     []leaderboardEntry `json:"entries"`
	Total       int                `json:"total"`
	CurrentPage int                `json:"currentPage"`
	PageCount   int                `json:"pageCount"`
	Profile     struct {
		XP    float64 `json:"xp"`
		OptIn bool    `json:"optIn"`
		Name  any     `json:"name"`
	} `json:"profile"`
	MyRank any `json:"myRank"`
}

func (s *Server) buildLeaderboard(ctx context.Context, sess *Session, page int) (leaderboardPayload, error) {
	const pageSize = 25
	payload := leaderboardPayload{}
	classIDs, err := s.userClassIDs(ctx, sess.ID)
	if err != nil {
		return payload, err
	}
	total := 0
	if len(classIDs) > 0 {
		sharedIDs, err := s.sharedUserIDs(ctx, classIDs)
		if err != nil {
			return payload, err
		}
		if len(sharedIDs) > 0 {
			_ = s.db.Pool.QueryRow(ctx, `
				SELECT count(*)::int FROM public.profiles
				WHERE leaderboard_opt_in = true AND id = ANY($1::uuid[])`, uuidArray(sharedIDs)).Scan(&total)
		}
	}
	pageCount := int(math.Ceil(float64(total) / float64(pageSize)))
	if pageCount < 1 {
		pageCount = 1
	}
	currentPage := page
	if currentPage < 1 {
		currentPage = 1
	}
	if currentPage > pageCount {
		currentPage = pageCount
	}
	entries, err := s.leaderboardEntries(ctx, sess.ID, pageSize, (currentPage-1)*pageSize)
	if err != nil {
		return payload, err
	}
	payload.Entries = entries
	payload.Total = total
	payload.CurrentPage = currentPage
	payload.PageCount = pageCount

	var optIn bool
	var name *string
	_ = s.db.Pool.QueryRow(ctx, `
		SELECT leaderboard_opt_in, leaderboard_name FROM profiles WHERE id = $1::uuid LIMIT 1`, sess.ID).Scan(&optIn, &name)
	sharedXP := 0.0
	if len(classIDs) > 0 {
		_ = s.db.Pool.QueryRow(ctx, `
			SELECT COALESCE(SUM(a.xp_awarded), 0)::float
			FROM public.attempts a
			JOIN public.quizzes q ON q.id = a.quiz_id
			WHERE a.student_id = $1::uuid AND q.class_id = ANY($2::uuid[])
				AND a.xp_awarded_at IS NOT NULL AND `+sharedXPExists, sess.ID, uuidArray(classIDs)).Scan(&sharedXP)
	}
	payload.Profile.XP = sharedXP
	payload.Profile.OptIn = optIn
	if name != nil {
		payload.Profile.Name = *name
	}

	if len(classIDs) > 0 {
		sharedIDs, err := s.sharedUserIDs(ctx, classIDs)
		if err == nil && len(sharedIDs) > 0 {
			var totalOpted, ahead int
			var myXP float64
			var myOptIn bool
			classArray := uuidArray(classIDs)
			sharedArray := uuidArray(sharedIDs)
			err = s.db.Pool.QueryRow(ctx, `
				WITH shared_xp AS (
					SELECT a.student_id, COALESCE(SUM(a.xp_awarded), 0) AS xp
					FROM public.attempts a
					JOIN public.quizzes q ON q.id = a.quiz_id
					WHERE q.class_id = ANY($1::uuid[])
						AND a.xp_awarded_at IS NOT NULL AND `+sharedXPExists+`
					GROUP BY a.student_id
				),
				candidates AS (
					SELECT p.id, p.leaderboard_opt_in, COALESCE(s.xp, 0) AS xp
					FROM public.profiles p
					LEFT JOIN shared_xp s ON s.student_id = p.id
					WHERE p.id = ANY($2::uuid[])
				)
				SELECT
					(SELECT COUNT(*) FROM candidates WHERE leaderboard_opt_in = true)::int,
					(SELECT COUNT(*) FROM candidates c2 WHERE c2.leaderboard_opt_in = true AND c2.xp > me.xp)::int,
					me.xp::float,
					me.leaderboard_opt_in
				FROM candidates me
				WHERE me.id = $3::uuid
				LIMIT 1`, classArray, sharedArray, sess.ID).Scan(&totalOpted, &ahead, &myXP, &myOptIn)
			if err == nil && myOptIn {
				payload.MyRank = map[string]any{"rank": ahead + 1, "total": totalOpted, "xp": myXP}
			}
		}
	}
	return payload, nil
}

func (s *Server) handleLeaderboardPage(w http.ResponseWriter, r *http.Request, sess *Session) {
	payload, err := s.buildLeaderboard(r.Context(), sess, 1)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load the leaderboard.")
		return
	}
	writeJSON(w, http.StatusOK, payload)
}

func (s *Server) handleLeaderboardPageData(w http.ResponseWriter, r *http.Request, sess *Session) {
	payload, err := s.buildLeaderboard(r.Context(), sess, parsePageParam(r, "page"))
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load the leaderboard.")
		return
	}
	writeJSON(w, http.StatusOK, payload)
}

func (s *Server) handleNotificationsPageData(w http.ResponseWriter, r *http.Request, sess *Session) {
	ctx := r.Context()
	const pageSize = 20
	requestedPage := parsePageParam(r, "page")
	var totalCount int
	if err := s.db.Pool.QueryRow(ctx, `SELECT count(*)::int FROM notifications WHERE user_id = $1::uuid`, sess.ID).Scan(&totalCount); err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load your notifications.")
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
	rows, err := s.db.Pool.Query(ctx, `
		SELECT id::text, type, title, COALESCE(body, ''), COALESCE(href, ''), created_at, read_at
		FROM notifications WHERE user_id = $1::uuid
		ORDER BY created_at DESC LIMIT $2 OFFSET $3`, sess.ID, pageSize, (currentPage-1)*pageSize)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load your notifications.")
		return
	}
	notifications := []map[string]any{}
	for rows.Next() {
		var id, notifType, title, body, href string
		var createdAt time.Time
		var readAt *time.Time
		if err := rows.Scan(&id, &notifType, &title, &body, &href, &createdAt, &readAt); err != nil {
			continue
		}
		var readValue any
		if readAt != nil {
			readValue = formatTime(readAt)
		}
		notifications = append(notifications, map[string]any{
			"id": id, "type": notifType, "title": title, "body": body, "href": href,
			"created_at": formatTime(&createdAt), "read_at": readValue,
		})
	}
	rows.Close()
	var unreadCount int
	_ = s.db.Pool.QueryRow(ctx, `SELECT count(*)::int FROM notifications WHERE user_id = $1::uuid AND read_at IS NULL`, sess.ID).Scan(&unreadCount)
	writeJSON(w, http.StatusOK, map[string]any{
		"notifications": notifications, "totalCount": totalCount, "unreadCount": unreadCount,
		"currentPage": currentPage, "pageCount": pageCount,
	})
}

func (s *Server) handleNotificationsPage(w http.ResponseWriter, r *http.Request, sess *Session) {
	rows, err := s.db.Pool.Query(r.Context(), `
		SELECT id::text, type, title, COALESCE(body, ''), COALESCE(href, ''), created_at, read_at
		FROM notifications WHERE user_id = $1::uuid
		ORDER BY created_at DESC LIMIT 20`, sess.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load your notifications.")
		return
	}
	defer rows.Close()
	notifications := []map[string]any{}
	for rows.Next() {
		var id, notifType, title, body, href string
		var createdAt time.Time
		var readAt *time.Time
		if rows.Scan(&id, &notifType, &title, &body, &href, &createdAt, &readAt) != nil {
			continue
		}
		var readValue any
		if readAt != nil {
			readValue = formatTime(readAt)
		}
		notifications = append(notifications, map[string]any{
			"id": id, "type": notifType, "title": title, "body": body, "href": href,
			"created_at": formatTime(&createdAt), "read_at": readValue,
		})
	}
	writeJSON(w, http.StatusOK, map[string]any{"notifications": notifications})
}

// sortIntsDesc keeps small helper slices deterministic.
func sortIntsDesc(values []int) {
	sort.Sort(sort.Reverse(sort.IntSlice(values)))
}
