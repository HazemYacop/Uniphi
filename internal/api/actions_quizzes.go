package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"uniphi/internal/storage"
)

var cairoLocation = func() *time.Location {
	location, err := time.LoadLocation("Africa/Cairo")
	if err != nil {
		return time.FixedZone("Cairo", 2*3600)
	}
	return location
}()

func cairoInputToUTC(value string) (time.Time, bool) {
	parsed, err := time.ParseInLocation("2006-01-02T15:04", strings.TrimSpace(value), cairoLocation)
	if err != nil {
		return time.Time{}, false
	}
	return parsed.UTC(), true
}

func isQuizFinished(startAt time.Time, joinWindowMinutes, durationMinutes int, now time.Time) bool {
	end := startAt.Add(time.Duration(joinWindowMinutes+durationMinutes) * time.Minute)
	return !end.After(now)
}

func (s *Server) canManageQuiz(ctx context.Context, quizID, instructorID string) (bool, error) {
	var one int
	err := s.db.Pool.QueryRow(ctx, `
		SELECT 1 FROM quizzes q
		JOIN classes c ON c.id = q.class_id
		WHERE q.id = $1::uuid AND (
			c.instructor_id = $2::uuid OR EXISTS (
				SELECT 1 FROM class_instructors ci
				WHERE ci.class_id = c.id AND ci.instructor_id = $2::uuid
			)
		) LIMIT 1`, quizID, instructorID).Scan(&one)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return true, nil
}

func (s *Server) subjectHasAttempts(ctx context.Context, quizID string) (bool, error) {
	var has bool
	err := s.db.Pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM attempts WHERE quiz_id = $1::uuid)`, quizID).Scan(&has)
	return has, err
}

type audienceSelection struct {
	Audience   string
	StudentIDs []string
}

func (s *Server) readAudience(ctx context.Context, classID string, data *reqData) (audienceSelection, string) {
	audience := "class"
	if strings.TrimSpace(data.Get("audience")) == "selected" {
		audience = "selected"
	}
	if audience == "class" {
		return audienceSelection{Audience: audience}, ""
	}
	requested := []string{}
	seen := map[string]bool{}
	for _, value := range data.GetAll("selectedStudentIds") {
		value = strings.TrimSpace(value)
		if isUUID(value) && !seen[value] {
			seen[value] = true
			requested = append(requested, value)
		}
	}
	if len(requested) == 0 {
		return audienceSelection{}, "Select at least one student for this quiz."
	}
	rows, err := s.db.Pool.Query(ctx, `
		SELECT student_id::text FROM enrollments
		WHERE class_id = $1::uuid AND student_id = ANY($2::uuid[])`, classID, uuidArray(requested))
	if err != nil {
		return audienceSelection{}, "Could not load the class roster. Try again."
	}
	defer rows.Close()
	valid := []string{}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err == nil {
			valid = append(valid, id)
		}
	}
	if len(valid) == 0 {
		return audienceSelection{}, "Choose students who are enrolled in this class."
	}
	return audienceSelection{Audience: audience, StudentIDs: valid}, ""
}

func (s *Server) saveQuizStudents(ctx context.Context, quizID string, audience audienceSelection) error {
	if _, err := s.db.Pool.Exec(ctx, `DELETE FROM quiz_students WHERE quiz_id = $1::uuid`, quizID); err != nil {
		return err
	}
	if audience.Audience != "selected" || len(audience.StudentIDs) == 0 {
		return nil
	}
	_, err := s.db.Pool.Exec(ctx, `
		INSERT INTO quiz_students (quiz_id, student_id)
		SELECT $1::uuid, unnest($2::uuid[])
		ON CONFLICT DO NOTHING`, quizID, uuidArray(audience.StudentIDs))
	return err
}

type quizSettings struct {
	Title             string
	StartAt           time.Time
	JoinWindowMinutes int
	DurationMinutes   int
	ShuffleQuestions  bool
	ShuffleOptions    bool
	OnePerPage        bool
}

func readQuizSettings(data *reqData) (quizSettings, string) {
	settings := quizSettings{}
	settings.Title = strings.TrimSpace(data.Get("title"))
	if settings.Title == "" {
		return settings, "Enter a quiz title."
	}
	if utf8.RuneCountInString(settings.Title) > 120 {
		return settings, "Quiz titles must be 120 characters or fewer."
	}
	startAtUTC := strings.TrimSpace(data.Get("startAtUtc"))
	var startAt time.Time
	if startAtUTC != "" {
		parsed, err := time.Parse(time.RFC3339, startAtUTC)
		if err != nil {
			return settings, "Enter a valid start time."
		}
		startAt = parsed.UTC()
	} else {
		parsed, ok := cairoInputToUTC(data.Get("startAt"))
		if !ok {
			return settings, "Enter a valid start time."
		}
		startAt = parsed
	}
	if !startAt.After(time.Now().UTC()) {
		return settings, "The quiz start time must be in the future."
	}
	settings.StartAt = startAt

	joinWindow, ok := data.Int("joinWindowMinutes")
	if !ok {
		raw := strings.TrimSpace(data.Get("joinWindowMinutes"))
		if raw == "" {
			joinWindow = 15
		} else {
			return settings, "Join window must be between 1 and 525,600 minutes."
		}
	}
	if joinWindow < 1 || joinWindow > 525600 {
		return settings, "Join window must be between 1 and 525,600 minutes."
	}
	settings.JoinWindowMinutes = joinWindow

	duration, ok := data.Int("durationMinutes")
	if !ok || duration < 1 {
		return settings, "Duration must be a positive number of minutes."
	}
	settings.DurationMinutes = duration
	settings.ShuffleQuestions = data.Bool("shuffleQuestions")
	settings.ShuffleOptions = data.Bool("shuffleOptions")
	settings.OnePerPage = data.Bool("onePerPage")
	return settings, ""
}

var imageExtensions = map[string]string{
	"image/jpeg": "jpg",
	"image/png":  "png",
	"image/webp": "webp",
}

func readImageUpload(data *reqData, field, label string) (*fileUpload, string) {
	file, err := data.File(field)
	if err != nil {
		return nil, "Could not read the " + label + "."
	}
	if file == nil || len(file.Data) == 0 {
		return nil, ""
	}
	contentType := strings.ToLower(strings.TrimSpace(strings.Split(file.ContentType, ";")[0]))
	if _, ok := imageExtensions[contentType]; !ok {
		return nil, "Use a JPG, PNG, or WebP " + label + "."
	}
	if len(file.Data) > 5*1024*1024 {
		return nil, capitalizeFirst(label) + " must be 5 MB or smaller."
	}
	return file, ""
}

func imageExtension(file *fileUpload) string {
	contentType := strings.ToLower(strings.TrimSpace(strings.Split(file.ContentType, ";")[0]))
	if ext, ok := imageExtensions[contentType]; ok {
		return ext
	}
	if index := strings.LastIndex(file.Name, "."); index >= 0 {
		ext := strings.ToLower(strings.TrimPrefix(file.Name[index:], "."))
		if ext == "jpeg" {
			ext = "jpg"
		}
		if ext == "jpg" || ext == "png" || ext == "webp" {
			return ext
		}
	}
	return "bin"
}

func generateFilePath(userID string, file *fileUpload) string {
	return userID + "/" + randomUUID() + "." + imageExtension(file)
}

type optionInput struct {
	Text              string
	File              *fileUpload
	ExistingImagePath string
}

type questionInput struct {
	Text         string
	Points       float64
	Options      []optionInput
	CorrectIndex int
}

type savedOption struct {
	Text     string
	ImageURL string
}

func readQuestion(data *reqData) (questionInput, string) {
	input := questionInput{Points: 1, CorrectIndex: -1}
	input.Text = strings.TrimSpace(data.Get("questionText"))
	if utf8.RuneCountInString(input.Text) > 2000 {
		return input, "Question text must be 2,000 characters or fewer."
	}
	if data.Has("points") {
		value, ok := data.Float("points")
		if !ok {
			value = 0
		}
		input.Points = value
	}
	if correct, ok := data.Int("correctOption"); ok {
		input.CorrectIndex = correct
	}
	const optionLabels = "ABCDEF"
	for index := 0; index < 6; index++ {
		fieldName := fmt.Sprintf("option%d", index+1)
		if !data.Has(fieldName) {
			break
		}
		label := fmt.Sprintf("image for option %c", optionLabels[index])
		file, message := readImageUpload(data, fmt.Sprintf("optionImage%d", index+1), label)
		if message != "" {
			return input, message
		}
		input.Options = append(input.Options, optionInput{
			Text:              strings.TrimSpace(data.Get(fieldName)),
			File:              file,
			ExistingImagePath: strings.TrimSpace(data.Get(fmt.Sprintf("optionImagePath%d", index+1))),
		})
	}
	if len(input.Options) < 2 || len(input.Options) > 6 {
		return input, "Add between two and six answer options."
	}
	textualOptions := map[string]bool{}
	for _, option := range input.Options {
		if utf8.RuneCountInString(option.Text) > 500 {
			return input, "Answer options must be 500 characters or fewer."
		}
		if option.Text == "" && option.File == nil && option.ExistingImagePath == "" {
			return input, "Fill in every answer option, or add an option image."
		}
		if option.Text != "" {
			key := strings.ToLower(option.Text)
			if textualOptions[key] {
				return input, "Each answer option must be different."
			}
			textualOptions[key] = true
		}
	}
	if input.Points <= 0 {
		return input, "Points must be greater than zero."
	}
	if input.CorrectIndex < 0 || input.CorrectIndex >= len(input.Options) {
		return input, "Choose one correct option."
	}
	return input, ""
}

func (s *Server) uploadQuestionImage(ctx context.Context, userID string, file *fileUpload, label string) (string, string) {
	if file == nil {
		return "", ""
	}
	path := generateFilePath(userID, file)
	if err := s.storage.Upload(ctx, storage.BucketQuestionImages, path, file.Data, file.ContentType); err != nil {
		return "", "Could not upload the " + label + ": " + err.Error()
	}
	return path, ""
}

func (s *Server) uploadOptionImages(ctx context.Context, userID string, options []optionInput) ([]savedOption, []string, string) {
	saved := make([]savedOption, 0, len(options))
	uploaded := []string{}
	for _, option := range options {
		imageURL := ""
		if strings.HasPrefix(option.ExistingImagePath, userID+"/") {
			imageURL = option.ExistingImagePath
		}
		if option.File != nil {
			path := generateFilePath(userID, option.File)
			if err := s.storage.Upload(ctx, storage.BucketQuestionImages, path, option.File.Data, option.File.ContentType); err != nil {
				if len(uploaded) > 0 {
					_ = s.storage.DeleteMany(ctx, storage.BucketQuestionImages, uploaded)
				}
				return nil, nil, "Could not upload an option image: " + err.Error()
			}
			uploaded = append(uploaded, path)
			imageURL = path
		}
		saved = append(saved, savedOption{Text: option.Text, ImageURL: imageURL})
	}
	return saved, uploaded, ""
}

func (s *Server) saveQuizQuestion(ctx context.Context, quizID string, position int, question questionInput, options []savedOption, imageURL any, questionID *string) (string, error) {
	tx, err := s.db.Pool.Begin(ctx)
	if err != nil {
		return "", err
	}
	defer tx.Rollback(ctx)
	var savedID string
	if questionID != nil {
		tag, err := tx.Exec(ctx, `
			UPDATE questions SET text = $1, points = $2, image_url = $3
			WHERE id = $4::uuid AND quiz_id = $5::uuid`, question.Text, question.Points, imageURL, *questionID, quizID)
		if err != nil {
			return "", err
		}
		if tag.RowsAffected() == 0 {
			return "", errors.New("question not found")
		}
		if _, err := tx.Exec(ctx, `DELETE FROM options WHERE question_id = $1::uuid`, *questionID); err != nil {
			return "", err
		}
		savedID = *questionID
	} else {
		if err := tx.QueryRow(ctx, `
			INSERT INTO questions (quiz_id, text, points, position, image_url)
			VALUES ($1::uuid, $2, $3, $4, $5)
			RETURNING id::text`, quizID, question.Text, question.Points, position, imageURL).Scan(&savedID); err != nil {
			return "", err
		}
	}
	for index, option := range options {
		var optionID string
		if err := tx.QueryRow(ctx, `
			INSERT INTO options (question_id, text, position, image_url)
			VALUES ($1::uuid, $2, $3, $4)
			RETURNING id::text`, savedID, option.Text, index, nullableString(option.ImageURL)).Scan(&optionID); err != nil {
			return "", err
		}
		if index == question.CorrectIndex {
			if _, err := tx.Exec(ctx, `INSERT INTO correct_options (question_id, option_id) VALUES ($1::uuid, $2::uuid)`, savedID, optionID); err != nil {
				return "", err
			}
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return "", err
	}
	return savedID, nil
}

func (s *Server) removeUnusedQuestionImages(ctx context.Context, paths []string) bool {
	unique := []string{}
	seen := map[string]bool{}
	for _, path := range paths {
		path = strings.TrimSpace(path)
		if path != "" && !seen[path] {
			seen[path] = true
			unique = append(unique, path)
		}
	}
	if len(unique) == 0 {
		return false
	}
	stillUsed := map[string]bool{}
	rows, err := s.db.Pool.Query(ctx, `
		SELECT image_url FROM questions WHERE image_url = ANY($1::text[])
		UNION
		SELECT image_url FROM options WHERE image_url = ANY($1::text[])`, unique)
	if err != nil {
		return true
	}
	for rows.Next() {
		var url string
		if err := rows.Scan(&url); err == nil {
			stillUsed[url] = true
		}
	}
	rows.Close()
	unused := []string{}
	for _, path := range unique {
		if !stillUsed[path] {
			unused = append(unused, path)
		}
	}
	if len(unused) == 0 {
		return false
	}
	if err := s.storage.DeleteMany(ctx, storage.BucketQuestionImages, unused); err != nil {
		return true
	}
	return false
}

func (s *Server) questionOptionImageURLs(ctx context.Context, questionID string) []string {
	rows, err := s.db.Pool.Query(ctx, `
		SELECT image_url FROM options
		WHERE question_id = $1::uuid AND image_url IS NOT NULL AND image_url <> ''`, questionID)
	if err != nil {
		return nil
	}
	defer rows.Close()
	paths := []string{}
	for rows.Next() {
		var path string
		if err := rows.Scan(&path); err == nil {
			paths = append(paths, path)
		}
	}
	return paths
}

const rescoreQuizAttemptsSQL = `
	UPDATE attempts a
	SET score = (
		SELECT coalesce(sum(q.points), 0)
		FROM answers ans
		JOIN questions q ON q.id = ans.question_id AND q.cancelled_at IS NULL
		JOIN correct_options co
			ON co.question_id = ans.question_id
			AND co.option_id = ans.option_id
		WHERE ans.attempt_id = a.id
	)
	WHERE a.quiz_id = $1::uuid AND a.submitted_at IS NOT NULL`

func rescoreAttempts(ctx context.Context, tx pgx.Tx, quizID string) error {
	if _, err := tx.Exec(ctx, rescoreQuizAttemptsSQL, quizID); err != nil {
		return err
	}
	rows, err := tx.Query(ctx, `SELECT id::text FROM attempts WHERE quiz_id = $1::uuid AND submitted_at IS NOT NULL`, quizID)
	if err != nil {
		return err
	}
	attemptIDs := []string{}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return err
		}
		attemptIDs = append(attemptIDs, id)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	for _, attemptID := range attemptIDs {
		if _, err := tx.Exec(ctx, `SELECT public.recompute_attempt_xp($1::uuid)`, attemptID); err != nil {
			return err
		}
	}
	return nil
}

func (s *Server) actionQuizCreate(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	if sess.Role != "instructor" {
		resultError(w, "Only instructors can create quizzes.")
		return
	}
	classID := strings.TrimSpace(data.Get("classId"))
	if !isUUID(classID) {
		resultError(w, "Choose one of your classes.")
		return
	}
	ctx := r.Context()
	var one int
	err := s.db.Pool.QueryRow(ctx, `
		SELECT 1 FROM classes c
		WHERE c.id = $1::uuid AND (
			c.instructor_id = $2::uuid OR EXISTS (
				SELECT 1 FROM class_instructors ci
				WHERE ci.class_id = c.id AND ci.instructor_id = $2::uuid
			)
		) LIMIT 1`, classID, sess.ID).Scan(&one)
	if err != nil {
		resultError(w, "Choose one of your classes.")
		return
	}
	settings, message := readQuizSettings(data)
	if message != "" {
		resultError(w, message)
		return
	}
	audience, message := s.readAudience(ctx, classID, data)
	if message != "" {
		resultError(w, message)
		return
	}
	gradeRelease := "immediate"
	if strings.TrimSpace(data.Get("gradeRelease")) == "manual" {
		gradeRelease = "manual"
	}
	var quizID string
	err = s.db.Pool.QueryRow(ctx, `
		INSERT INTO quizzes (
			title, class_id, start_at, join_window_minutes, duration_minutes,
			shuffle_questions, shuffle_options, one_per_page, grade_release, audience
		) VALUES ($1, $2::uuid, $3, $4, $5, $6, $7, $8, $9, $10)
		RETURNING id::text`,
		settings.Title, classID, settings.StartAt, settings.JoinWindowMinutes, settings.DurationMinutes,
		settings.ShuffleQuestions, settings.ShuffleOptions, settings.OnePerPage, gradeRelease, audience.Audience,
	).Scan(&quizID)
	if err != nil {
		resultError(w, "Could not create the quiz. Try again.")
		return
	}
	if err := s.saveQuizStudents(ctx, quizID, audience); err != nil {
		_, _ = s.db.Pool.Exec(ctx, `DELETE FROM quizzes WHERE id = $1::uuid`, quizID)
		resultError(w, "Could not save the quiz audience. Try again.")
		return
	}
	writeResult(w, map[string]any{
		"redirect": "/instructor/quizzes/" + quizID + "?created=1",
		"success":  "Quiz created.",
	})
}

func (s *Server) actionQuizUpdateSettings(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	quizID := strings.TrimSpace(data.Get("quizId"))
	if !isUUID(quizID) {
		resultError(w, "This quiz could not be found.")
		return
	}
	ctx := r.Context()
	allowed, err := s.canManageQuiz(ctx, quizID, sess.ID)
	if err != nil || !allowed {
		resultError(w, "This quiz could not be found.")
		return
	}
	var classID, status string
	err = s.db.Pool.QueryRow(ctx, `SELECT class_id::text, COALESCE(status, 'draft') FROM quizzes WHERE id = $1::uuid LIMIT 1`, quizID).Scan(&classID, &status)
	if err != nil {
		resultError(w, "This quiz could not be found.")
		return
	}

	gradeRelease := "immediate"
	if strings.TrimSpace(data.Get("gradeRelease")) == "manual" {
		gradeRelease = "manual"
	}
	if _, err := s.db.Pool.Exec(ctx, `UPDATE quizzes SET grade_release = $1 WHERE id = $2::uuid`, gradeRelease, quizID); err != nil {
		resultError(w, "Could not save quiz settings. Try again.")
		return
	}
	audience, message := s.readAudience(ctx, classID, data)
	if message != "" {
		resultError(w, message)
		return
	}
	if _, err := s.db.Pool.Exec(ctx, `UPDATE quizzes SET audience = $1 WHERE id = $2::uuid`, audience.Audience, quizID); err != nil {
		resultError(w, "Could not save the quiz audience. Try again.")
		return
	}
	if err := s.saveQuizStudents(ctx, quizID, audience); err != nil {
		resultError(w, "Could not save the quiz audience. Try again.")
		return
	}

	hasAttempts, _ := s.subjectHasAttempts(ctx, quizID)
	if hasAttempts {
		resultSuccess(w, "Quiz audience saved. Schedule and content stay locked after an attempt starts.")
		return
	}
	settings, message := readQuizSettings(data)
	if message != "" {
		resultError(w, message)
		return
	}
	_, err = s.db.Pool.Exec(ctx, `
		UPDATE quizzes SET
			title = $1, start_at = $2, join_window_minutes = $3, duration_minutes = $4,
			shuffle_questions = $5, shuffle_options = $6, one_per_page = $7
		WHERE id = $8::uuid`,
		settings.Title, settings.StartAt, settings.JoinWindowMinutes, settings.DurationMinutes,
		settings.ShuffleQuestions, settings.ShuffleOptions, settings.OnePerPage, quizID)
	if err != nil {
		resultError(w, "Could not save quiz settings. Try again.")
		return
	}
	resultSuccess(w, "Quiz settings saved.")
}

func (s *Server) actionQuizUpdateGrades(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	quizID := strings.TrimSpace(data.Get("quizId"))
	if !isUUID(quizID) {
		resultError(w, "This quiz could not be found.")
		return
	}
	mode := strings.TrimSpace(data.Get("gradeRelease"))
	if mode != "immediate" && mode != "manual" {
		resultError(w, "Choose when grades should be released.")
		return
	}
	allowed, err := s.canManageQuiz(r.Context(), quizID, sess.ID)
	if err != nil || !allowed {
		resultError(w, "This quiz could not be found.")
		return
	}
	if _, err := s.db.Pool.Exec(r.Context(), `UPDATE quizzes SET grade_release = $1 WHERE id = $2::uuid`, mode, quizID); err != nil {
		resultError(w, "Could not update grade release. Try again.")
		return
	}
	if mode == "immediate" {
		resultSuccess(w, "Grades release immediately after submission.")
		return
	}
	resultSuccess(w, "Grades stay hidden until you release them.")
}

func (s *Server) actionQuizReleaseGrades(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	quizID := strings.TrimSpace(data.Get("quizId"))
	if !isUUID(quizID) {
		resultError(w, "This quiz could not be found.")
		return
	}
	ctx := r.Context()
	allowed, err := s.canManageQuiz(ctx, quizID, sess.ID)
	if err != nil || !allowed {
		resultError(w, "This quiz could not be found.")
		return
	}
	var title, releasedAt string
	err = s.db.Pool.QueryRow(ctx, `SELECT title, COALESCE(grades_released_at::text, '') FROM quizzes WHERE id = $1::uuid LIMIT 1`, quizID).Scan(&title, &releasedAt)
	if err != nil {
		resultError(w, "This quiz could not be found.")
		return
	}
	if releasedAt != "" {
		resultSuccess(w, "Grades were already sent to students.")
		return
	}
	showAnswers := data.Bool("showAnswersToStudents")
	now := time.Now().UTC()
	if _, err := s.db.Pool.Exec(ctx, `
		UPDATE quizzes SET grade_release = 'manual', grades_released_at = $1, show_answers_to_students = $2
		WHERE id = $3::uuid`, now, showAnswers, quizID); err != nil {
		resultError(w, "Could not send the grades. Please try again.")
		return
	}
	_, _ = s.db.Pool.Exec(ctx, `
		UPDATE public.attempts SET submitted_at = submitted_at
		WHERE quiz_id = $1::uuid AND submitted_at IS NOT NULL AND score IS NOT NULL AND xp_awarded_at IS NULL`, quizID)
	_, _ = s.db.Pool.Exec(ctx, `
		INSERT INTO public.notifications (user_id, type, title, body, href, source_key)
		SELECT a.student_id, 'grade_released', 'Quiz grade released',
			'The grade for "' || $2::text || '" was released.',
			'/student/results/' || a.id::text,
			'grade-released:' || $1::text || ':' || a.student_id::text
		FROM public.attempts a
		WHERE a.quiz_id = $1::uuid AND a.submitted_at IS NOT NULL
		ON CONFLICT (source_key) DO NOTHING`, quizID, title)
	resultSuccess(w, "Grades sent. Students can now see their scores.")
}

func (s *Server) actionQuizAddQuestion(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	quizID := strings.TrimSpace(data.Get("quizId"))
	if !isUUID(quizID) {
		resultError(w, "This quiz could not be found.")
		return
	}
	question, message := readQuestion(data)
	if message != "" {
		resultError(w, message)
		return
	}
	imageFile, message := readImageUpload(data, "questionImage", "question image")
	if message != "" {
		resultError(w, message)
		return
	}
	if question.Text == "" && imageFile == nil {
		resultError(w, "Add question text or an image before saving.")
		return
	}
	ctx := r.Context()
	allowed, err := s.canManageQuiz(ctx, quizID, sess.ID)
	if err != nil || !allowed {
		resultError(w, "This quiz could not be found.")
		return
	}
	var status string
	if err := s.db.Pool.QueryRow(ctx, `SELECT COALESCE(status, 'draft') FROM quizzes WHERE id = $1::uuid LIMIT 1`, quizID).Scan(&status); err != nil {
		resultError(w, "This quiz could not be found.")
		return
	}
	hasAttempts, _ := s.subjectHasAttempts(ctx, quizID)
	if status != "draft" && hasAttempts {
		resultError(w, "This quiz already has attempts. Add questions before students start, or duplicate the quiz for a new version.")
		return
	}
	var nextPosition int
	if err := s.db.Pool.QueryRow(ctx, `SELECT COALESCE(MAX(position), -1) + 1 FROM questions WHERE quiz_id = $1::uuid`, quizID).Scan(&nextPosition); err != nil {
		resultError(w, "Could not add the question. Try again.")
		return
	}
	imagePath, message := s.uploadQuestionImage(ctx, sess.ID, imageFile, "question image")
	if message != "" {
		resultError(w, message)
		return
	}
	uploaded := []string{}
	if imagePath != "" {
		uploaded = append(uploaded, imagePath)
	}
	options, optionUploads, message := s.uploadOptionImages(ctx, sess.ID, question.Options)
	uploaded = append(uploaded, optionUploads...)
	if message != "" {
		resultError(w, message)
		return
	}
	var imageURL any
	if imagePath != "" {
		imageURL = imagePath
	}
	if _, err := s.saveQuizQuestion(ctx, quizID, nextPosition, question, options, imageURL, nil); err != nil {
		if len(uploaded) > 0 {
			_ = s.storage.DeleteMany(ctx, storage.BucketQuestionImages, uploaded)
		}
		resultError(w, "Could not save the question: "+dbMessage(err))
		return
	}
	resultSuccess(w, "Question added to the quiz.")
}

func (s *Server) actionQuizUpdateQuestion(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	quizID := strings.TrimSpace(data.Get("quizId"))
	questionID := strings.TrimSpace(data.Get("questionId"))
	if !isUUID(quizID) || !isUUID(questionID) {
		resultError(w, "This question could not be found.")
		return
	}
	question, message := readQuestion(data)
	if message != "" {
		resultError(w, message)
		return
	}
	imageFile, message := readImageUpload(data, "questionImage", "question image")
	if message != "" {
		resultError(w, message)
		return
	}
	ctx := r.Context()
	allowed, err := s.canManageQuiz(ctx, quizID, sess.ID)
	if err != nil || !allowed {
		resultError(w, "This quiz could not be found.")
		return
	}
	var status string
	if err := s.db.Pool.QueryRow(ctx, `SELECT COALESCE(status, 'draft') FROM quizzes WHERE id = $1::uuid LIMIT 1`, quizID).Scan(&status); err != nil {
		resultError(w, "This quiz could not be found.")
		return
	}
	hasAttempts, _ := s.subjectHasAttempts(ctx, quizID)
	if status != "draft" && hasAttempts {
		resultError(w, "This quiz already has attempts. Edit questions before students start, or duplicate the quiz for a new version.")
		return
	}
	var currentImage, position string
	err = s.db.Pool.QueryRow(ctx, `
		SELECT COALESCE(image_url, ''), position::text FROM questions
		WHERE id = $1::uuid AND quiz_id = $2::uuid LIMIT 1`, questionID, quizID).Scan(&currentImage, &position)
	if err != nil {
		resultError(w, "This question could not be found.")
		return
	}
	removeImage := data.Bool("removeQuestionImage")
	keepsImage := !removeImage && currentImage != ""
	if question.Text == "" && imageFile == nil && !keepsImage {
		resultError(w, "Add question text or an image before saving.")
		return
	}
	oldOptionImages := s.questionOptionImageURLs(ctx, questionID)

	var newImagePath string
	uploaded := []string{}
	if imageFile != nil {
		path, message := s.uploadQuestionImage(ctx, sess.ID, imageFile, "question image")
		if message != "" {
			resultError(w, message)
			return
		}
		newImagePath = path
		uploaded = append(uploaded, path)
	}
	options, optionUploads, message := s.uploadOptionImages(ctx, sess.ID, question.Options)
	uploaded = append(uploaded, optionUploads...)
	if message != "" {
		resultError(w, message)
		return
	}
	var imageURL any
	switch {
	case newImagePath != "":
		imageURL = newImagePath
	case removeImage:
		imageURL = nil
	case currentImage != "":
		imageURL = currentImage
	}
	positionValue, _ := strconv.Atoi(position)
	if _, err := s.saveQuizQuestion(ctx, quizID, positionValue, question, options, imageURL, &questionID); err != nil {
		if len(uploaded) > 0 {
			_ = s.storage.DeleteMany(ctx, storage.BucketQuestionImages, uploaded)
		}
		resultError(w, "Could not save the question: "+dbMessage(err))
		return
	}

	oldPaths := append([]string{}, oldOptionImages...)
	if currentImage != "" && currentImage != newImagePath {
		oldPaths = append(oldPaths, currentImage)
	}
	s.removeUnusedQuestionImages(ctx, oldPaths)
	resultSuccess(w, "Question saved.")
}

func (s *Server) actionQuizChangeCorrectOption(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	quizID := strings.TrimSpace(data.Get("quizId"))
	questionID := strings.TrimSpace(data.Get("questionId"))
	optionID := strings.TrimSpace(data.Get("optionId"))
	if !isUUID(quizID) || !isUUID(questionID) || !isUUID(optionID) {
		resultError(w, "Choose a correct answer for this question.")
		return
	}
	ctx := r.Context()
	allowed, err := s.canManageQuiz(ctx, quizID, sess.ID)
	if err != nil || !allowed {
		resultError(w, "This quiz could not be found.")
		return
	}
	var one int
	err = s.db.Pool.QueryRow(ctx, `SELECT 1 FROM options WHERE id = $1::uuid AND question_id = $2::uuid LIMIT 1`, optionID, questionID).Scan(&one)
	if err != nil {
		resultError(w, "That answer does not belong to this question.")
		return
	}
	tx, err := s.db.Pool.Begin(ctx)
	if err != nil {
		resultError(w, "Could not change the correct answer. Please try again.")
		return
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, `SELECT id FROM quizzes WHERE id = $1::uuid FOR UPDATE`, quizID); err != nil {
		resultError(w, "Could not change the correct answer. Please try again.")
		return
	}
	if _, err := tx.Exec(ctx, `UPDATE correct_options SET option_id = $1::uuid WHERE question_id = $2::uuid`, optionID, questionID); err != nil {
		resultError(w, dbMessage(err))
		return
	}
	if err := rescoreAttempts(ctx, tx, quizID); err != nil {
		resultError(w, dbMessage(err))
		return
	}
	if err := tx.Commit(ctx); err != nil {
		resultError(w, "Could not change the correct answer. Please try again.")
		return
	}
	resultSuccess(w, "Correct answer updated. Scores were recalculated.")
}

func (s *Server) actionQuizSetQuestionCancelled(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	quizID := strings.TrimSpace(data.Get("quizId"))
	questionID := strings.TrimSpace(data.Get("questionId"))
	if !isUUID(quizID) || !isUUID(questionID) {
		resultError(w, "This question could not be found.")
		return
	}
	cancelled := strings.TrimSpace(data.Get("cancelled")) == "1"
	ctx := r.Context()
	allowed, err := s.canManageQuiz(ctx, quizID, sess.ID)
	if err != nil || !allowed {
		resultError(w, "This quiz could not be found.")
		return
	}
	var cancelledAt string
	err = s.db.Pool.QueryRow(ctx, `
		SELECT COALESCE(cancelled_at::text, '') FROM questions
		WHERE id = $1::uuid AND quiz_id = $2::uuid LIMIT 1`, questionID, quizID).Scan(&cancelledAt)
	if err != nil {
		resultError(w, "This question could not be found.")
		return
	}
	alreadyCancelled := cancelledAt != ""
	if cancelled == alreadyCancelled {
		if cancelled {
			resultSuccess(w, "This question is already cancelled.")
		} else {
			resultSuccess(w, "This question is already active.")
		}
		return
	}
	tx, err := s.db.Pool.Begin(ctx)
	if err != nil {
		resultError(w, "Could not update this question. Please try again.")
		return
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, `SELECT id FROM quizzes WHERE id = $1::uuid FOR UPDATE`, quizID); err != nil {
		resultError(w, "Could not update this question. Please try again.")
		return
	}
	if cancelled {
		_, err = tx.Exec(ctx, `UPDATE questions SET cancelled_at = clock_timestamp() WHERE id = $1::uuid AND quiz_id = $2::uuid`, questionID, quizID)
	} else {
		_, err = tx.Exec(ctx, `UPDATE questions SET cancelled_at = NULL WHERE id = $1::uuid AND quiz_id = $2::uuid`, questionID, quizID)
	}
	if err != nil {
		resultError(w, dbMessage(err))
		return
	}
	if err := rescoreAttempts(ctx, tx, quizID); err != nil {
		resultError(w, dbMessage(err))
		return
	}
	if err := tx.Commit(ctx); err != nil {
		resultError(w, "Could not update this question. Please try again.")
		return
	}
	if cancelled {
		resultSuccess(w, "Question cancelled. Its points were removed from scores.")
	} else {
		resultSuccess(w, "Question restored. Scores were recalculated.")
	}
}

func (s *Server) actionQuizDeleteQuestion(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	quizID := strings.TrimSpace(data.Get("quizId"))
	questionID := strings.TrimSpace(data.Get("questionId"))
	if !isUUID(quizID) || !isUUID(questionID) {
		resultError(w, "This question could not be found.")
		return
	}
	ctx := r.Context()
	allowed, err := s.canManageQuiz(ctx, quizID, sess.ID)
	if err != nil || !allowed {
		resultError(w, "This quiz could not be found.")
		return
	}
	var status string
	if err := s.db.Pool.QueryRow(ctx, `SELECT COALESCE(status, 'draft') FROM quizzes WHERE id = $1::uuid LIMIT 1`, quizID).Scan(&status); err != nil {
		resultError(w, "This quiz could not be found.")
		return
	}
	hasAttempts, _ := s.subjectHasAttempts(ctx, quizID)
	if status != "draft" && hasAttempts {
		resultError(w, "This quiz already has attempts. Delete questions before students start, or duplicate the quiz for a new version.")
		return
	}
	var questionImage string
	err = s.db.Pool.QueryRow(ctx, `
		SELECT COALESCE(image_url, '') FROM questions
		WHERE id = $1::uuid AND quiz_id = $2::uuid LIMIT 1`, questionID, quizID).Scan(&questionImage)
	if err != nil {
		resultError(w, "This question could not be found.")
		return
	}
	optionImages := s.questionOptionImageURLs(ctx, questionID)
	tag, err := s.db.Pool.Exec(ctx, `DELETE FROM questions WHERE id = $1::uuid AND quiz_id = $2::uuid`, questionID, quizID)
	if err != nil {
		resultError(w, "Could not delete the question. Try again.")
		return
	}
	if tag.RowsAffected() == 0 {
		resultError(w, "This question could not be found.")
		return
	}
	if questionImage != "" {
		optionImages = append(optionImages, questionImage)
	}
	s.removeUnusedQuestionImages(ctx, optionImages)
	resultSuccess(w, "Question removed.")
}

func (s *Server) actionQuizReorderQuestions(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	quizID := strings.TrimSpace(data.Get("quizId"))
	questionID := strings.TrimSpace(data.Get("questionId"))
	direction := strings.TrimSpace(data.Get("direction"))
	orderRaw := strings.TrimSpace(data.Get("order"))
	if !isUUID(quizID) {
		resultError(w, "This quiz could not be found.")
		return
	}
	if orderRaw == "" {
		if !isUUID(questionID) || (direction != "up" && direction != "down") {
			resultError(w, "Choose a question to move.")
			return
		}
	}
	ctx := r.Context()
	allowed, err := s.canManageQuiz(ctx, quizID, sess.ID)
	if err != nil || !allowed {
		resultError(w, "This quiz could not be found.")
		return
	}
	hasAttempts, _ := s.subjectHasAttempts(ctx, quizID)
	if hasAttempts {
		resultError(w, "This quiz already has attempts. Reorder questions before students start, or duplicate the quiz for a new version.")
		return
	}
	rows, err := s.db.Pool.Query(ctx, `SELECT id::text FROM questions WHERE quiz_id = $1::uuid ORDER BY position ASC, id ASC`, quizID)
	if err != nil {
		resultError(w, "Could not reorder questions. Try again.")
		return
	}
	ids := []string{}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err == nil {
			ids = append(ids, id)
		}
	}
	rows.Close()
	if len(ids) == 0 {
		resultError(w, "Could not reorder questions. Try again.")
		return
	}
	nextOrder := append([]string{}, ids...)
	if orderRaw != "" {
		var parsed []string
		if err := json.Unmarshal([]byte(orderRaw), &parsed); err != nil || len(parsed) != len(ids) {
			resultError(w, "The new question order could not be read. Refresh the page and try again.")
			return
		}
		seen := map[string]bool{}
		valid := true
		for _, id := range parsed {
			if !isUUID(id) || seen[id] {
				valid = false
				break
			}
			seen[id] = true
		}
		for _, id := range ids {
			if !seen[id] {
				valid = false
				break
			}
		}
		if !valid {
			resultError(w, "The new question order could not be read. Refresh the page and try again.")
			return
		}
		nextOrder = parsed
	} else {
		index := -1
		for position, id := range ids {
			if id == questionID {
				index = position
				break
			}
		}
		if index == -1 {
			resultError(w, "This question could not be found.")
			return
		}
		target := index - 1
		if direction == "down" {
			target = index + 1
		}
		if target < 0 || target >= len(ids) {
			resultSuccess(w, "Question order updated.")
			return
		}
		nextOrder[index], nextOrder[target] = nextOrder[target], nextOrder[index]
	}
	tx, err := s.db.Pool.Begin(ctx)
	if err != nil {
		resultError(w, "Could not reorder questions. Try again.")
		return
	}
	defer tx.Rollback(ctx)
	for position, id := range nextOrder {
		if _, err := tx.Exec(ctx, `UPDATE questions SET position = $1 WHERE id = $2::uuid AND quiz_id = $3::uuid`, position, id, quizID); err != nil {
			resultError(w, "Could not reorder questions. Try again.")
			return
		}
	}
	if err := tx.Commit(ctx); err != nil {
		resultError(w, "Could not reorder questions. Try again.")
		return
	}
	resultSuccess(w, "Question order updated.")
}

func (s *Server) actionQuizDuplicate(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	quizID := strings.TrimSpace(data.Get("quizId"))
	if !isUUID(quizID) {
		resultError(w, "This quiz could not be found.")
		return
	}
	ctx := r.Context()
	allowed, err := s.canManageQuiz(ctx, quizID, sess.ID)
	if err != nil || !allowed {
		resultError(w, "This quiz could not be found.")
		return
	}
	var classID, title string
	var startAt time.Time
	var joinWindow, duration int
	var shuffleQuestions, shuffleOptions, onePerPage bool
	var gradeRelease, audience string
	err = s.db.Pool.QueryRow(ctx, `
		SELECT class_id::text, title, start_at, join_window_minutes, duration_minutes,
		       shuffle_questions, shuffle_options, one_per_page, grade_release, COALESCE(audience, 'class')
		FROM quizzes WHERE id = $1::uuid LIMIT 1`, quizID).Scan(
		&classID, &title, &startAt, &joinWindow, &duration,
		&shuffleQuestions, &shuffleOptions, &onePerPage, &gradeRelease, &audience)
	if err != nil {
		resultError(w, "This quiz could not be found.")
		return
	}
	nextStart := startAt
	if earliest := time.Now().UTC().Add(time.Hour); nextStart.Before(earliest) {
		nextStart = earliest
	}
	var newQuizID string
	err = s.db.Pool.QueryRow(ctx, `
		INSERT INTO quizzes (
			title, class_id, start_at, join_window_minutes, duration_minutes,
			shuffle_questions, shuffle_options, one_per_page, grade_release, audience, status
		) VALUES ($1, $2::uuid, $3, $4, $5, $6, $7, $8, $9, $10, 'draft')
		RETURNING id::text`,
		truncateRunes(title+" (copy)", 120), classID, nextStart, joinWindow, duration,
		shuffleQuestions, shuffleOptions, onePerPage, gradeRelease, audience,
	).Scan(&newQuizID)
	if err != nil {
		resultError(w, "Could not duplicate the quiz. Try again.")
		return
	}
	cleanup := func() {
		_, _ = s.db.Pool.Exec(ctx, `DELETE FROM quizzes WHERE id = $1::uuid`, newQuizID)
	}
	if audience == "selected" {
		if _, err := s.db.Pool.Exec(ctx, `
			INSERT INTO quiz_students (quiz_id, student_id)
			SELECT $1::uuid, student_id FROM quiz_students WHERE quiz_id = $2::uuid
			ON CONFLICT DO NOTHING`, newQuizID, quizID); err != nil {
			cleanup()
			resultError(w, "Could not duplicate the quiz. Try again.")
			return
		}
	}
	rows, err := s.db.Pool.Query(ctx, `SELECT id::text FROM questions WHERE quiz_id = $1::uuid ORDER BY position ASC, id ASC`, quizID)
	if err != nil {
		cleanup()
		resultError(w, "Could not duplicate the quiz. Try again.")
		return
	}
	sourceQuestions := []string{}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err == nil {
			sourceQuestions = append(sourceQuestions, id)
		}
	}
	rows.Close()
	err = s.db.WithUser(ctx, sess.ID, func(tx pgx.Tx) error {
		for index, sourceQuestionID := range sourceQuestions {
			var newQuestionID string
			if err := tx.QueryRow(ctx, `SELECT public.duplicate_quiz_question($1::uuid, $2::uuid, $3)::text`, sourceQuestionID, newQuizID, index).Scan(&newQuestionID); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		cleanup()
		resultError(w, "Could not duplicate the quiz: "+dbMessage(err))
		return
	}
	destination := "/instructor/quizzes/" + newQuizID + "?duplicated=1"
	if strings.TrimSpace(data.Get("returnTo")) == "list" {
		destination = "/instructor/quizzes?duplicated=1"
	}
	writeResult(w, map[string]any{"redirect": destination, "success": "Quiz duplicated as a new draft."})
}

func (s *Server) actionQuizImportQuestions(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	quizID := strings.TrimSpace(data.Get("quizId"))
	sourceQuizID := strings.TrimSpace(data.Get("sourceQuizId"))
	if !isUUID(quizID) || !isUUID(sourceQuizID) {
		resultError(w, "Choose a quiz to import questions from.")
		return
	}
	selected := []string{}
	seen := map[string]bool{}
	for _, value := range data.GetAll("questionIds") {
		value = strings.TrimSpace(value)
		if isUUID(value) && !seen[value] {
			seen[value] = true
			selected = append(selected, value)
		}
	}
	if len(selected) == 0 {
		resultError(w, "Choose at least one question to import.")
		return
	}
	ctx := r.Context()
	allowed, err := s.canManageQuiz(ctx, quizID, sess.ID)
	if err != nil || !allowed {
		resultError(w, "This quiz could not be found.")
		return
	}
	sourceAllowed, err := s.canManageQuiz(ctx, sourceQuizID, sess.ID)
	if err != nil || !sourceAllowed {
		resultError(w, "The source quiz could not be found.")
		return
	}
	hasAttempts, _ := s.subjectHasAttempts(ctx, quizID)
	if hasAttempts {
		resultError(w, "This quiz already has attempts. Import questions before students start, or duplicate the quiz for a new version.")
		return
	}
	rows, err := s.db.Pool.Query(ctx, `
		SELECT id::text FROM questions
		WHERE quiz_id = $1::uuid AND id = ANY($2::uuid[])
		ORDER BY position ASC, id ASC`, sourceQuizID, uuidArray(selected))
	if err != nil {
		resultError(w, "Could not import questions. Try again.")
		return
	}
	questionIDs := []string{}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err == nil {
			questionIDs = append(questionIDs, id)
		}
	}
	rows.Close()
	if len(questionIDs) == 0 {
		resultError(w, "Those questions are no longer available to import.")
		return
	}
	var nextPosition int
	if err := s.db.Pool.QueryRow(ctx, `SELECT COALESCE(MAX(position), -1) + 1 FROM questions WHERE quiz_id = $1::uuid`, quizID).Scan(&nextPosition); err != nil {
		resultError(w, "Could not import questions. Try again.")
		return
	}
	imported := 0
	err = s.db.WithUser(ctx, sess.ID, func(tx pgx.Tx) error {
		for _, sourceQuestionID := range questionIDs {
			var newQuestionID string
			if err := tx.QueryRow(ctx, `SELECT public.duplicate_quiz_question($1::uuid, $2::uuid, $3)::text`, sourceQuestionID, quizID, nextPosition).Scan(&newQuestionID); err != nil {
				return err
			}
			nextPosition++
			imported++
		}
		return nil
	})
	if err != nil {
		resultError(w, "Could not import questions: "+dbMessage(err))
		return
	}
	label := "questions"
	if imported == 1 {
		label = "question"
	}
	resultSuccess(w, fmt.Sprintf("%d %s imported.", imported, label))
}

func (s *Server) actionQuizDelete(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	quizID := strings.TrimSpace(data.Get("quizId"))
	if !isUUID(quizID) {
		resultError(w, "This quiz could not be found.")
		return
	}
	ctx := r.Context()
	allowed, err := s.canManageQuiz(ctx, quizID, sess.ID)
	if err != nil || !allowed {
		resultError(w, "This quiz could not be found.")
		return
	}
	var status string
	var startAt time.Time
	var joinWindow, duration int
	err = s.db.Pool.QueryRow(ctx, `
		SELECT COALESCE(status, 'draft'), start_at, join_window_minutes, duration_minutes
		FROM quizzes WHERE id = $1::uuid LIMIT 1`, quizID).Scan(&status, &startAt, &joinWindow, &duration)
	if err != nil {
		resultError(w, "This quiz could not be found.")
		return
	}
	attemptRows, _ := s.db.Pool.Query(ctx, `SELECT id::text FROM attempts WHERE quiz_id = $1::uuid`, quizID)
	attemptIDs := []string{}
	if attemptRows != nil {
		for attemptRows.Next() {
			var id string
			if err := attemptRows.Scan(&id); err == nil {
				attemptIDs = append(attemptIDs, id)
			}
		}
		attemptRows.Close()
	}
	finished := isQuizFinished(startAt, joinWindow, duration, time.Now().UTC())
	if status == "published" && !(len(attemptIDs) > 0 && finished) {
		if _, err := s.db.Pool.Exec(ctx, `UPDATE quizzes SET status = 'cancelled' WHERE id = $1::uuid`, quizID); err != nil {
			resultError(w, "Could not cancel the quiz. Try again.")
			return
		}
		writeResult(w, map[string]any{"redirect": "/instructor/quizzes?cancelled=1", "success": "Quiz cancelled."})
		return
	}

	rows, err := s.db.Pool.Query(ctx, `
		SELECT image_url FROM questions WHERE quiz_id = $1::uuid AND image_url IS NOT NULL
		UNION
		SELECT o.image_url FROM options o JOIN questions q ON q.id = o.question_id
		WHERE q.quiz_id = $1::uuid AND o.image_url IS NOT NULL`, quizID)
	paths := []string{}
	if err == nil {
		for rows.Next() {
			var path string
			if err := rows.Scan(&path); err == nil && path != "" {
				paths = append(paths, path)
			}
		}
		rows.Close()
	}
	tag, err := s.db.Pool.Exec(ctx, `DELETE FROM quizzes WHERE id = $1::uuid`, quizID)
	if err != nil {
		resultError(w, "Could not delete the quiz. Refresh the page and try again.")
		return
	}
	if tag.RowsAffected() == 0 {
		resultError(w, "This quiz could not be found.")
		return
	}
	cleanupFailed := s.removeUnusedQuestionImages(ctx, paths)
	destination := "/instructor/quizzes?deleted=1"
	if cleanupFailed {
		destination += "&storageCleanup=1"
	}
	writeResult(w, map[string]any{"redirect": destination, "success": "Quiz deleted."})
}

func (s *Server) actionQuizGetClassStudents(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	classID := strings.TrimSpace(data.Get("classId"))
	if !isUUID(classID) {
		writeResult(w, map[string]any{"students": []any{}, "error": "Choose one of your classes."})
		return
	}
	if sess.Role != "instructor" {
		writeResult(w, map[string]any{"students": []any{}, "error": "Only instructors can view class rosters."})
		return
	}
	ctx := r.Context()
	var one int
	err := s.db.Pool.QueryRow(ctx, `
		SELECT 1 FROM classes c
		WHERE c.id = $1::uuid AND (
			c.instructor_id = $2::uuid OR EXISTS (
				SELECT 1 FROM class_instructors ci
				WHERE ci.class_id = c.id AND ci.instructor_id = $2::uuid
			)
		) LIMIT 1`, classID, sess.ID).Scan(&one)
	if err != nil {
		writeResult(w, map[string]any{"students": []any{}, "error": "Choose one of your classes."})
		return
	}
	rows, err := s.db.Pool.Query(ctx, `
		SELECT p.id::text, COALESCE(p.full_name, ''), COALESCE(p.student_id, ''), COALESCE(p.email, '')
		FROM enrollments e
		JOIN profiles p ON p.id = e.student_id
		WHERE e.class_id = $1::uuid
		ORDER BY COALESCE(p.full_name, p.email, ''), p.student_id NULLS LAST`, classID)
	if err != nil {
		writeResult(w, map[string]any{"students": []any{}, "error": "Could not load the class roster."})
		return
	}
	defer rows.Close()
	students := []map[string]any{}
	for rows.Next() {
		var id, fullName, studentID, email string
		if err := rows.Scan(&id, &fullName, &studentID, &email); err != nil {
			continue
		}
		students = append(students, map[string]any{
			"id":         id,
			"full_name":  nullString(fullName),
			"student_id": nullString(studentID),
			"email":      nullString(email),
		})
	}
	writeResult(w, map[string]any{"students": students})
}

func (s *Server) actionQuizPublish(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	quizID := strings.TrimSpace(data.Get("quizId"))
	if !isUUID(quizID) {
		resultError(w, "This quiz could not be found.")
		return
	}
	ctx := r.Context()
	allowed, err := s.canManageQuiz(ctx, quizID, sess.ID)
	if err != nil || !allowed {
		resultError(w, "This quiz could not be found.")
		return
	}
	var status string
	var startAt time.Time
	err = s.db.Pool.QueryRow(ctx, `SELECT COALESCE(status, 'draft'), start_at FROM quizzes WHERE id = $1::uuid LIMIT 1`, quizID).Scan(&status, &startAt)
	if err != nil {
		resultError(w, "This quiz could not be found.")
		return
	}
	if status == "published" {
		resultSuccess(w, "This quiz is already published.")
		return
	}
	if status == "cancelled" {
		resultError(w, "This quiz was cancelled and cannot be published.")
		return
	}
	if !startAt.After(time.Now().UTC()) {
		resultError(w, "The quiz start time must be in the future.")
		return
	}
	var count int
	if err := s.db.Pool.QueryRow(ctx, `SELECT count(*)::int FROM questions WHERE quiz_id = $1::uuid`, quizID).Scan(&count); err != nil {
		resultError(w, "Could not publish the quiz. Try again.")
		return
	}
	if count == 0 {
		resultError(w, "Add at least one question before publishing.")
		return
	}
	var invalid int
	err = s.db.Pool.QueryRow(ctx, `
		SELECT count(*)::int FROM questions q
		WHERE q.quiz_id = $1::uuid AND (
			(SELECT count(*) FROM options o WHERE o.question_id = q.id) NOT BETWEEN 2 AND 6
			OR NOT EXISTS (
				SELECT 1 FROM correct_options co
				JOIN options o ON o.id = co.option_id AND o.question_id = q.id
				WHERE co.question_id = q.id
			)
		)`, quizID).Scan(&invalid)
	if err != nil {
		resultError(w, "Could not publish the quiz. Try again.")
		return
	}
	if invalid > 0 {
		resultError(w, "Every question needs two to six options and exactly one correct answer.")
		return
	}
	if _, err := s.db.Pool.Exec(ctx, `UPDATE quizzes SET status = 'published' WHERE id = $1::uuid`, quizID); err != nil {
		resultError(w, "Could not publish the quiz. Try again.")
		return
	}
	writeResult(w, map[string]any{"redirect": "/instructor/quizzes/" + quizID + "?published=1", "success": "Quiz published."})
}

func (s *Server) actionQuizGrantExtraTime(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData) {
	quizID := strings.TrimSpace(data.Get("quizId"))
	attemptID := strings.TrimSpace(data.Get("attemptId"))
	if !isUUID(quizID) || !isUUID(attemptID) {
		resultError(w, "Choose a valid student attempt.")
		return
	}
	raw := strings.TrimSpace(data.Get("extraMinutes"))
	extraMinutes, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || extraMinutes < 0 || extraMinutes > 60 {
		resultError(w, "Extra time must be a whole number between 0 and 60 minutes.")
		return
	}
	ctx := r.Context()
	allowed, err := s.canManageQuiz(ctx, quizID, sess.ID)
	if err != nil || !allowed {
		resultError(w, "This quiz could not be found.")
		return
	}
	var duration float64
	if err := s.db.Pool.QueryRow(ctx, `SELECT duration_minutes::float FROM quizzes WHERE id = $1::uuid LIMIT 1`, quizID).Scan(&duration); err != nil {
		resultError(w, "This quiz could not be found.")
		return
	}
	var submittedAt string
	var currentExtra int
	var startedAt time.Time
	err = s.db.Pool.QueryRow(ctx, `
		SELECT COALESCE(submitted_at::text, ''), COALESCE(extra_minutes, 0), started_at
		FROM attempts WHERE id = $1::uuid AND quiz_id = $2::uuid LIMIT 1`, attemptID, quizID).Scan(&submittedAt, &currentExtra, &startedAt)
	if err != nil {
		resultError(w, "This student attempt could not be found.")
		return
	}
	if submittedAt != "" {
		resultError(w, "This attempt was already submitted.")
		return
	}
	_ = currentExtra
	endsAt := startedAt.Add(time.Duration(int(duration)+int(extraMinutes)) * time.Minute)
	if !endsAt.After(time.Now().UTC()) {
		resultError(w, "The new end time must be in the future. Remove and restart the attempt if it already expired.")
		return
	}
	if _, err := s.db.Pool.Exec(ctx, `UPDATE attempts SET extra_minutes = $1, ends_at = $2 WHERE id = $3::uuid`, extraMinutes, endsAt, attemptID); err != nil {
		resultError(w, "Could not update extra time. Try again.")
		return
	}
	resultSuccess(w, fmt.Sprintf("Extra time updated to %d minutes.", extraMinutes))
}
