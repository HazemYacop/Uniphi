package api

import (
	"context"
	"errors"
	"math"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"
)

func shuffleWithSeed[T any](items []T, seed uint32) []T {
	shuffled := append([]T{}, items...)
	state := seed
	random := func() float64 {
		state += 0x6d2b79f5
		value := state
		value = (value ^ (value >> 15)) * (value | 1)
		value ^= value + (value^(value>>7))*(value|61)
		return float64(value^(value>>14)) / 4294967296.0
	}
	for index := len(shuffled) - 1; index > 0; index-- {
		target := int(random() * float64(index+1))
		shuffled[index], shuffled[target] = shuffled[target], shuffled[index]
	}
	return shuffled
}

func seedForQuestion(seed uint32, questionID string) uint32 {
	hash := seed
	for _, char := range questionID {
		hash = (hash ^ uint32(char)) * 16777619
	}
	return hash
}

func (s *Server) autoSubmitAttempt(ctx context.Context, userID, attemptID string) {
	_ = s.db.WithUser(ctx, userID, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `SELECT * FROM public.submit_quiz_attempt($1::uuid)`, attemptID)
		return err
	})
}

func (s *Server) handleQuizLobby(w http.ResponseWriter, r *http.Request, sess *Session) {
	quizID := r.PathValue("quizId")
	if !isUUID(quizID) {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	ctx := r.Context()
	var title, status, classID, audience string
	var startAt time.Time
	var joinWindow, duration int
	err := s.db.Pool.QueryRow(ctx, `
		SELECT title, start_at, join_window_minutes, duration_minutes, status, class_id::text, COALESCE(audience, 'class')
		FROM quizzes WHERE id = $1::uuid LIMIT 1`, quizID).Scan(&title, &startAt, &joinWindow, &duration, &status, &classID, &audience)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && status != "published") {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load this quiz.")
		return
	}
	var enrolled int
	_ = s.db.Pool.QueryRow(ctx, `SELECT 1 FROM enrollments WHERE class_id = $1::uuid AND student_id = $2::uuid LIMIT 1`, classID, sess.ID).Scan(&enrolled)
	isEnrolled := enrolled == 1

	var attemptID string
	var endsAt time.Time
	var submittedAt *time.Time
	attemptErr := s.db.Pool.QueryRow(ctx, `
		SELECT id::text, ends_at, submitted_at FROM attempts
		WHERE quiz_id = $1::uuid AND student_id = $2::uuid LIMIT 1`, quizID, sess.ID).Scan(&attemptID, &endsAt, &submittedAt)
	hasAttempt := attemptErr == nil
	if hasAttempt && submittedAt != nil {
		writeJSON(w, http.StatusOK, map[string]any{"redirect": "/quiz/" + quizID + "/submitted?attemptId=" + attemptID})
		return
	}
	if hasAttempt && !endsAt.After(time.Now().UTC()) {
		s.autoSubmitAttempt(ctx, sess.ID, attemptID)
		writeJSON(w, http.StatusOK, map[string]any{"redirect": "/quiz/" + quizID + "/submitted?attemptId=" + attemptID})
		return
	}
	if hasAttempt {
		writeJSON(w, http.StatusOK, map[string]any{"redirect": "/quiz/" + quizID + "/take"})
		return
	}

	if !isEnrolled {
		var className, joinCode string
		_ = s.db.Pool.QueryRow(ctx, `SELECT name, join_code FROM classes WHERE id = $1::uuid LIMIT 1`, classID).Scan(&className, &joinCode)
		writeJSON(w, http.StatusOK, map[string]any{
			"state": "join_class", "quiz": map[string]any{"id": quizID, "title": title},
			"className": className, "joinCode": joinCode,
		})
		return
	}
	if audience == "selected" {
		var invited int
		_ = s.db.Pool.QueryRow(ctx, `SELECT 1 FROM quiz_students WHERE quiz_id = $1::uuid AND student_id = $2::uuid LIMIT 1`, quizID, sess.ID).Scan(&invited)
		if invited != 1 {
			writeJSON(w, http.StatusOK, map[string]any{
				"state": "not_selected", "quiz": map[string]any{"id": quizID, "title": title},
			})
			return
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"state": "lobby",
		"quiz": map[string]any{
			"id": quizID, "title": title, "start_at": formatTime(&startAt),
			"join_window_minutes": joinWindow, "duration_minutes": duration,
		},
		"serverTime": time.Now().UTC().Format(time.RFC3339Nano),
	})
}

func (s *Server) handleQuizTake(w http.ResponseWriter, r *http.Request, sess *Session) {
	quizID := r.PathValue("quizId")
	if !isUUID(quizID) {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	ctx := r.Context()
	var attemptID string
	var endsAt time.Time
	var submittedAt *time.Time
	var shuffleSeed int64
	err := s.db.Pool.QueryRow(ctx, `
		SELECT id::text, ends_at, submitted_at, COALESCE(shuffle_seed, 0)
		FROM attempts WHERE quiz_id = $1::uuid AND student_id = $2::uuid LIMIT 1`, quizID, sess.ID).Scan(&attemptID, &endsAt, &submittedAt, &shuffleSeed)
	if errors.Is(err, pgx.ErrNoRows) {
		writeJSON(w, http.StatusOK, map[string]any{"redirect": "/quiz/" + quizID + "/lobby"})
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load this attempt.")
		return
	}
	if submittedAt != nil {
		writeJSON(w, http.StatusOK, map[string]any{"redirect": "/quiz/" + quizID + "/submitted?attemptId=" + attemptID})
		return
	}
	if !endsAt.After(time.Now().UTC()) {
		s.autoSubmitAttempt(ctx, sess.ID, attemptID)
		writeJSON(w, http.StatusOK, map[string]any{"redirect": "/quiz/" + quizID + "/submitted?attemptId=" + attemptID})
		return
	}
	var title string
	var shuffleQuestions, shuffleOptions, onePerPage bool
	err = s.db.Pool.QueryRow(ctx, `
		SELECT title, shuffle_questions, shuffle_options, one_per_page
		FROM quizzes WHERE id = $1::uuid AND status = 'published' LIMIT 1`, quizID).Scan(&title, &shuffleQuestions, &shuffleOptions, &onePerPage)
	if err != nil {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}

	type optionRow struct {
		ID         string
		QuestionID string
		Text       string
		ImageURL   string
	}
	type questionRow struct {
		ID       string
		Text     string
		Points   float64
		ImageURL string
		Options  []optionRow
	}
	qRows, err := s.db.Pool.Query(ctx, `
		SELECT id::text, COALESCE(text, ''), points::float, COALESCE(image_url, '')
		FROM questions WHERE quiz_id = $1::uuid AND cancelled_at IS NULL
		ORDER BY position, id`, quizID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load the questions.")
		return
	}
	questions := []questionRow{}
	questionIDs := []string{}
	for qRows.Next() {
		var item questionRow
		if qRows.Scan(&item.ID, &item.Text, &item.Points, &item.ImageURL) == nil {
			questions = append(questions, item)
			questionIDs = append(questionIDs, item.ID)
		}
	}
	qRows.Close()
	initialAnswers := map[string]string{}
	paths := []string{}
	for _, question := range questions {
		if question.ImageURL != "" {
			paths = append(paths, question.ImageURL)
		}
	}
	if len(questionIDs) > 0 {
		array := uuidArray(questionIDs)
		if rows, err := s.db.Pool.Query(ctx, `
			SELECT id::text, question_id::text, COALESCE(text, ''), COALESCE(image_url, '')
			FROM options WHERE question_id = ANY($1::uuid[]) ORDER BY position, id`, array); err == nil {
			byQuestion := map[string][]optionRow{}
			for rows.Next() {
				var option optionRow
				if rows.Scan(&option.ID, &option.QuestionID, &option.Text, &option.ImageURL) == nil {
					byQuestion[option.QuestionID] = append(byQuestion[option.QuestionID], option)
					if option.ImageURL != "" {
						paths = append(paths, option.ImageURL)
					}
				}
			}
			rows.Close()
			for index := range questions {
				questions[index].Options = byQuestion[questions[index].ID]
			}
		}
		if rows, err := s.db.Pool.Query(ctx, `SELECT question_id::text, option_id::text FROM answers WHERE attempt_id = $1::uuid`, attemptID); err == nil {
			for rows.Next() {
				var questionID, optionID string
				if rows.Scan(&questionID, &optionID) == nil {
					initialAnswers[questionID] = optionID
				}
			}
			rows.Close()
		}
	}
	signed := s.signQuestionImages(ctx, paths)

	ordered := questions
	if shuffleQuestions {
		ordered = shuffleWithSeed(questions, uint32(shuffleSeed))
	}
	questionViews := make([]map[string]any, 0, len(ordered))
	for _, question := range ordered {
		options := question.Options
		if shuffleOptions {
			options = shuffleWithSeed(question.Options, seedForQuestion(uint32(shuffleSeed), question.ID))
		}
		optionViews := make([]map[string]any, 0, len(options))
		for _, option := range options {
			imageURL := ""
			if option.ImageURL != "" {
				imageURL = signed[option.ImageURL]
			}
			optionViews = append(optionViews, map[string]any{
				"id": option.ID, "text": option.Text, "imageUrl": imageURL,
			})
		}
		questionImage := ""
		if question.ImageURL != "" {
			questionImage = signed[question.ImageURL]
		}
		questionViews = append(questionViews, map[string]any{
			"id": question.ID, "text": question.Text, "points": question.Points,
			"imageUrl": questionImage, "options": optionViews,
		})
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"attemptId": attemptID, "quizId": quizID, "title": title, "endsAt": formatTime(&endsAt),
		"serverTime": time.Now().UTC().Format(time.RFC3339Nano), "onePerPage": onePerPage,
		"questions": questionViews, "initialAnswers": initialAnswers,
	})
}

func (s *Server) handleQuizSubmitted(w http.ResponseWriter, r *http.Request, sess *Session) {
	quizID := r.PathValue("quizId")
	attemptID := r.URL.Query().Get("attemptId")
	if !isUUID(quizID) || !isUUID(attemptID) {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	ctx := r.Context()
	var submittedAt *time.Time
	var score *float64
	var title, gradeRelease string
	var releasedAt *time.Time
	var totalPoints float64
	err := s.db.Pool.QueryRow(ctx, `
		SELECT a.submitted_at, a.score::float, q.title, q.grade_release, q.grades_released_at,
			COALESCE((SELECT sum(qu.points) FROM questions qu WHERE qu.quiz_id = q.id AND qu.cancelled_at IS NULL), 0)::float
		FROM attempts a JOIN quizzes q ON q.id = a.quiz_id
		WHERE a.id = $1::uuid AND a.quiz_id = $2::uuid AND a.student_id = $3::uuid LIMIT 1`,
		attemptID, quizID, sess.ID).Scan(&submittedAt, &score, &title, &gradeRelease, &releasedAt, &totalPoints)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load this attempt.")
		return
	}
	if submittedAt == nil {
		writeJSON(w, http.StatusOK, map[string]any{"redirect": "/quiz/" + quizID + "/take"})
		return
	}
	gradeVisible := gradeRelease == "immediate" || releasedAt != nil
	var scoreValue, percentageValue, phiValue any
	if gradeVisible && score != nil {
		scoreValue = *score
		if totalPoints > 0 {
			percentageValue = (*score / totalPoints) * 100
		}
		rounded := math.Max(0, math.Round(*score))
		phiValue = rounded*10 + 20
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"attemptId": attemptID, "quizId": quizID, "quizTitle": title,
		"submittedAt": formatTime(submittedAt), "score": scoreValue, "totalPoints": totalPoints,
		"percentage": percentageValue, "phiEarned": phiValue, "scoreVisible": gradeVisible,
	})
}

func (s *Server) handleQuizSimulate(w http.ResponseWriter, r *http.Request, sess *Session) {
	quizID := r.PathValue("quizId")
	if !isUUID(quizID) {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	ctx := r.Context()
	var title, classID, className string
	var duration, joinWindow int
	var onePerPage bool
	err := s.db.Pool.QueryRow(ctx, `
		SELECT q.title, q.class_id::text, COALESCE(q.duration_minutes, 30), COALESCE(q.join_window_minutes, 10),
		       COALESCE(q.one_per_page, false), c.name
		FROM quizzes q JOIN classes c ON c.id = q.class_id
		WHERE q.id = $1::uuid AND (
			c.instructor_id = $2::uuid OR EXISTS (
				SELECT 1 FROM class_instructors ci WHERE ci.class_id = c.id AND ci.instructor_id = $2::uuid
			)
		) LIMIT 1`, quizID, sess.ID).Scan(&title, &classID, &duration, &joinWindow, &onePerPage, &className)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load this quiz.")
		return
	}
	type optionRow struct {
		ID         string
		QuestionID string
		Text       string
		ImageURL   string
	}
	type questionRow struct {
		ID       string
		Text     string
		Points   float64
		ImageURL string
	}
	qRows, err := s.db.Pool.Query(ctx, `
		SELECT id::text, COALESCE(text, ''), points::float, COALESCE(image_url, '')
		FROM questions WHERE quiz_id = $1::uuid AND cancelled_at IS NULL
		ORDER BY position ASC, id ASC`, quizID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Could not load this quiz.")
		return
	}
	questions := []questionRow{}
	questionIDs := []string{}
	paths := []string{}
	for qRows.Next() {
		var item questionRow
		if qRows.Scan(&item.ID, &item.Text, &item.Points, &item.ImageURL) == nil {
			questions = append(questions, item)
			questionIDs = append(questionIDs, item.ID)
			if item.ImageURL != "" {
				paths = append(paths, item.ImageURL)
			}
		}
	}
	qRows.Close()
	optionsByQuestion := map[string][]optionRow{}
	correctByQuestion := map[string]string{}
	if len(questionIDs) > 0 {
		array := uuidArray(questionIDs)
		if rows, err := s.db.Pool.Query(ctx, `
			SELECT id::text, question_id::text, COALESCE(text, ''), COALESCE(image_url, '')
			FROM options WHERE question_id = ANY($1::uuid[]) ORDER BY position ASC`, array); err == nil {
			for rows.Next() {
				var option optionRow
				if rows.Scan(&option.ID, &option.QuestionID, &option.Text, &option.ImageURL) == nil {
					optionsByQuestion[option.QuestionID] = append(optionsByQuestion[option.QuestionID], option)
					if option.ImageURL != "" {
						paths = append(paths, option.ImageURL)
					}
				}
			}
			rows.Close()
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
	signed := s.signQuestionImages(ctx, paths)
	simulationQuestions := []map[string]any{}
	for _, question := range questions {
		optionViews := []map[string]any{}
		for _, option := range optionsByQuestion[question.ID] {
			imageURL := ""
			if option.ImageURL != "" {
				imageURL = signed[option.ImageURL]
			}
			optionViews = append(optionViews, map[string]any{
				"id": option.ID, "text": option.Text, "imageUrl": imageURL,
				"isCorrect": correctByQuestion[question.ID] == option.ID,
			})
		}
		questionImage := ""
		if question.ImageURL != "" {
			questionImage = signed[question.ImageURL]
		}
		simulationQuestions = append(simulationQuestions, map[string]any{
			"id": question.ID, "text": question.Text, "points": question.Points,
			"imageUrl": questionImage, "options": optionViews,
		})
	}
	now := time.Now().UTC()
	writeJSON(w, http.StatusOK, map[string]any{
		"title": title, "className": className, "durationMinutes": duration,
		"joinWindowMinutes": joinWindow, "onePerPage": onePerPage,
		"startAt": formatTime(ptrTime(now.Add(10 * time.Second))), "serverTime": formatTime(&now),
		"questions": simulationQuestions,
	})
}

func ptrTime(value time.Time) *time.Time {
	return &value
}
