package api

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"uniphi/internal/auth"
	"uniphi/internal/config"
	"uniphi/internal/db"
	"uniphi/internal/storage"
)

func loadTestConfig(t *testing.T) *config.Config {
	t.Helper()
	rootEnv := filepath.Join("..", "..", ".env.local")
	if data, err := os.ReadFile(rootEnv); err == nil {
		for _, line := range strings.Split(string(data), "\n") {
			line = strings.TrimSpace(line)
			if line == "" || strings.HasPrefix(line, "#") {
				continue
			}
			idx := strings.IndexByte(line, '=')
			if idx <= 0 {
				continue
			}
			k := strings.TrimSpace(line[:idx])
			v := strings.TrimSpace(line[idx+1:])
			v = strings.Trim(v, `"'`)
			if os.Getenv(k) == "" {
				_ = os.Setenv(k, v)
			}
		}
	}
	cfg := config.Load()
	cfg.DevAuth = true
	if cfg.DatabaseURL == "" {
		t.Skip("DATABASE_URL not configured")
	}
	return cfg
}

type testClient struct {
	t      *testing.T
	base   string
	userID string
	email  string
	name   string
	role   string
}

func (c *testClient) do(method, path string, body io.Reader, contentType string) (int, []byte) {
	c.t.Helper()
	req, err := http.NewRequest(method, c.base+path, body)
	if err != nil {
		c.t.Fatalf("new request %s %s: %v", method, path, err)
	}
	req.Header.Set("X-Dev-User-Id", c.userID)
	req.Header.Set("X-Dev-Email", c.email)
	req.Header.Set("X-Dev-Name", c.name)
	req.Header.Set("X-Dev-Role", c.role)
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		c.t.Fatalf("do %s %s: %v", method, path, err)
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(resp.Body)
	if err != nil {
		c.t.Fatalf("read %s %s: %v", method, path, err)
	}
	return resp.StatusCode, raw
}

func (c *testClient) getJSON(path string) (int, map[string]any) {
	status, raw := c.do("GET", path, nil, "")
	var out map[string]any
	_ = json.Unmarshal(raw, &out)
	return status, out
}

func (c *testClient) postJSON(path string, payload any) (int, map[string]any) {
	b, _ := json.Marshal(payload)
	status, raw := c.do("POST", path, bytes.NewReader(b), "application/json")
	var out map[string]any
	_ = json.Unmarshal(raw, &out)
	return status, out
}

func (c *testClient) postForm(path string, fields map[string]string) (int, map[string]any) {
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	for k, v := range fields {
		_ = mw.WriteField(k, v)
	}
	_ = mw.Close()
	status, raw := c.do("POST", path, &buf, mw.FormDataContentType())
	var out map[string]any
	_ = json.Unmarshal(raw, &out)
	return status, out
}

func (c *testClient) postFormValues(path string, fields map[string][]string) (int, map[string]any) {
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	for k, values := range fields {
		for _, v := range values {
			_ = mw.WriteField(k, v)
		}
	}
	_ = mw.Close()
	status, raw := c.do("POST", path, &buf, mw.FormDataContentType())
	var out map[string]any
	_ = json.Unmarshal(raw, &out)
	return status, out
}

func assertStatus(t *testing.T, name string, got, want int, body map[string]any) {
	t.Helper()
	if got != want {
		t.Fatalf("%s: expected status %d, got %d, body=%v", name, want, got, body)
	}
	if errMsg, ok := body["error"].(string); ok && errMsg != "" {
		t.Fatalf("%s: unexpected action error: %q (body=%v)", name, errMsg, body)
	}
}

func TestFullAppWorkflowE2E(t *testing.T) {
	cfg := loadTestConfig(t)
	ctx := context.Background()
	database, err := db.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		t.Fatalf("db connect: %v", err)
	}
	defer database.Close()

	srv := New(cfg, database, auth.New(cfg), storage.New(cfg))
	mux := http.NewServeMux()
	srv.Register(mux)
	ts := httptest.NewServer(mux)
	defer ts.Close()

	suffix := time.Now().Format("20060102150405")
	instClerkID := "e2e_inst_" + suffix
	coInstClerkID := "e2e_coinst_" + suffix
	studClerkID := "e2e_stud_" + suffix

	inst := &testClient{t: t, base: ts.URL, userID: instClerkID, email: instClerkID + "@test.local", name: "E2E Instructor", role: "instructor"}
	coInst := &testClient{t: t, base: ts.URL, userID: coInstClerkID, email: coInstClerkID + "@test.local", name: "E2E CoInstructor", role: "instructor"}
	stud := &testClient{t: t, base: ts.URL, userID: studClerkID, email: studClerkID + "@test.local", name: "E2E Student", role: "student"}

	var createdClassIDs []string
	t.Cleanup(func() {
		for _, cid := range createdClassIDs {
			_, _ = database.Pool.Exec(ctx, `DELETE FROM classes WHERE id = $1::uuid`, cid)
		}
		_, _ = database.Pool.Exec(ctx, `DELETE FROM profiles WHERE clerk_user_id IN ($1, $2, $3)`, instClerkID, coInstClerkID, studClerkID)
	})

	// 1. Sessions & profile setup
	for _, tc := range []*testClient{inst, coInst, stud} {
		st, body := tc.getJSON("/api/session")
		assertStatus(t, "GET /api/session", st, 200, body)
		if body["authenticated"] != true {
			t.Fatalf("expected authenticated=true for %s, got %v", tc.userID, body)
		}
	}

	st, body := inst.postForm("/api/actions/profile-update", map[string]string{
		"fullName": "E2E Instructor",
	})
	assertStatus(t, "instructor profile-update", st, 200, body)

	st, body = coInst.postForm("/api/actions/profile-update", map[string]string{
		"fullName": "E2E CoInstructor",
	})
	assertStatus(t, "co-instructor profile-update", st, 200, body)

	st, body = stud.postForm("/api/actions/profile-update", map[string]string{
		"fullName":  "E2E Student",
		"studentId": "E2E" + suffix,
	})
	assertStatus(t, "student profile-update", st, 200, body)

	// 2. Shell & Overview
	st, body = inst.getJSON("/api/shell")
	assertStatus(t, "instructor /api/shell", st, 200, body)
	st, body = inst.getJSON("/api/instructor/overview")
	assertStatus(t, "instructor /api/instructor/overview", st, 200, body)

	// 3. Instructor creates a class
	st, body = inst.postForm("/api/actions/class-create", map[string]string{
		"name": "E2E Physics 101",
	})
	assertStatus(t, "class-create", st, 200, body)
	redir, _ := body["redirect"].(string)
	if !strings.HasPrefix(redir, "/instructor/classes/") {
		t.Fatalf("unexpected class-create redirect: %v", body)
	}
	classID := strings.TrimSuffix(strings.TrimPrefix(redir, "/instructor/classes/"), "?created=1")
	createdClassIDs = append(createdClassIDs, classID)

	st, body = inst.getJSON("/api/instructor/classes")
	assertStatus(t, "GET /api/instructor/classes", st, 200, body)
	classesList, _ := body["classes"].([]any)
	if len(classesList) == 0 {
		t.Fatalf("expected created class in /api/instructor/classes")
	}
	firstClass, _ := classesList[0].(map[string]any)
	joinCode, _ := firstClass["join_code"].(string)
	if joinCode == "" {
		t.Fatalf("expected join_code on class, got %v", firstClass)
	}

	st, body = inst.getJSON("/api/instructor/classes/" + classID + "?page=1&search=")
	assertStatus(t, "GET /api/instructor/classes/{classId}", st, 200, body)
	st, body = inst.getJSON("/api/instructor/classes/" + classID + "/settings")
	assertStatus(t, "GET /api/instructor/classes/{classId}/settings", st, 200, body)

	st, body = inst.postForm("/api/actions/class-update-name", map[string]string{
		"classId": classID,
		"name":    "E2E Physics 101 Updated",
	})
	assertStatus(t, "class-update-name", st, 200, body)

	st, body = inst.postForm("/api/actions/class-update-background", map[string]string{
		"classId":    classID,
		"background": "ocean",
	})
	assertStatus(t, "class-update-background", st, 200, body)

	// 4. Co-instructor invitation workflow
	st, body = inst.postForm("/api/actions/class-add-instructor", map[string]string{
		"classId": classID,
		"email":   coInst.email,
	})
	assertStatus(t, "class-add-instructor", st, 200, body)

	st, body = coInst.getJSON("/api/instructor/invitations")
	assertStatus(t, "GET /api/instructor/invitations", st, 200, body)
	invites, _ := body["invites"].([]any)
	if len(invites) == 0 {
		t.Fatalf("expected pending invite for co-instructor, got %v", body)
	}

	st, body = coInst.postJSON("/api/actions/class-respond-invite", map[string]any{
		"classId": classID,
		"accept":  true,
	})
	assertStatus(t, "class-respond-invite", st, 200, body)

	st, body = coInst.getJSON("/api/instructor/classes/" + classID)
	assertStatus(t, "co-instructor GET /api/instructor/classes/{classId}", st, 200, body)

	// 5. Student joins class
	st, body = stud.postForm("/api/actions/class-join", map[string]string{
		"code": joinCode,
	})
	assertStatus(t, "class-join", st, 200, body)

	st, body = stud.getJSON("/api/student/overview")
	assertStatus(t, "GET /api/student/overview", st, 200, body)
	st, body = stud.getJSON("/api/student/classes")
	assertStatus(t, "GET /api/student/classes", st, 200, body)
	st, body = stud.getJSON("/api/student/classes/" + classID)
	assertStatus(t, "GET /api/student/classes/{classId}", st, 200, body)
	if body["name"] != "E2E Physics 101 Updated" {
		t.Fatalf("unexpected student class detail: %v", body)
	}
	if insts, ok := body["instructors"].([]any); !ok || len(insts) != 2 {
		t.Fatalf("expected 2 instructors in student class detail, got %v", body["instructors"])
	}

	// Instructor class detail should now show the enrolled student.
	st, body = inst.getJSON("/api/instructor/classes/" + classID + "?page=1&search=")
	assertStatus(t, "GET /api/instructor/classes/{classId} with student", st, 200, body)
	if totalEnrolled, _ := body["totalEnrolled"].(float64); totalEnrolled != 1 {
		t.Fatalf("expected totalEnrolled=1, got %v", body["totalEnrolled"])
	}

	// The quiz student picker expects the same camelCase roster fields as the quiz detail page.
	st, body = inst.postJSON("/api/actions/quiz-get-class-students", map[string]any{"classId": classID})
	assertStatus(t, "quiz-get-class-students", st, 200, body)
	roster, _ := body["students"].([]any)
	if len(roster) != 1 {
		t.Fatalf("expected 1 roster student, got %v", body["students"])
	}
	rosterStudent, _ := roster[0].(map[string]any)
	for _, key := range []string{"id", "fullName", "studentId", "email"} {
		if _, ok := rosterStudent[key]; !ok {
			t.Fatalf("roster student missing %q: %v", key, rosterStudent)
		}
	}
	if _, hasSnakeCase := rosterStudent["student_id"]; hasSnakeCase {
		t.Fatalf("roster student should not expose snake_case fields: %v", rosterStudent)
	}
	if rosterStudent["fullName"] != "E2E Student" || rosterStudent["studentId"] != "E2E"+suffix {
		t.Fatalf("unexpected roster student values: %v", rosterStudent)
	}
	rosterStudentID, _ := rosterStudent["id"].(string)
	if !isUUID(rosterStudentID) {
		t.Fatalf("expected UUID roster student id, got %v", rosterStudent["id"])
	}

	// 6. Instructor creates a quiz, adds questions, publishes it
	cairoNow := time.Now().In(cairoLocation)
	startAt := cairoNow.Add(10 * time.Minute).Format("2006-01-02T15:04")
	st, body = inst.postForm("/api/actions/quiz-create", map[string]string{
		"classId":           classID,
		"title":             "E2E Midterm",
		"startAt":           startAt,
		"joinWindowMinutes": "30",
		"durationMinutes":   "30",
		"audience":          "class",
	})
	assertStatus(t, "quiz-create", st, 200, body)
	quizRedir, _ := body["redirect"].(string)
	quizID := strings.TrimPrefix(quizRedir, "/instructor/quizzes/")
	if idx := strings.Index(quizID, "?"); idx >= 0 {
		quizID = quizID[:idx]
	}

	// A selected-students quiz accepts repeated selectedStudentIds form fields.
	st, body = inst.postFormValues("/api/actions/quiz-create", map[string][]string{
		"classId":            []string{classID},
		"title":              []string{"E2E Selected Quiz"},
		"startAt":            []string{startAt},
		"joinWindowMinutes":  []string{"30"},
		"durationMinutes":    []string{"30"},
		"audience":           []string{"selected"},
		"selectedStudentIds": []string{rosterStudentID},
	})
	assertStatus(t, "quiz-create selected", st, 200, body)
	selectedRedir, _ := body["redirect"].(string)
	selectedQuizID := strings.TrimPrefix(selectedRedir, "/instructor/quizzes/")
	if idx := strings.Index(selectedQuizID, "?"); idx >= 0 {
		selectedQuizID = selectedQuizID[:idx]
	}
	st, body = inst.getJSON("/api/instructor/quizzes/" + selectedQuizID)
	assertStatus(t, "GET /api/instructor/quizzes/{selectedQuizId}", st, 200, body)
	if settings, _ := body["settingsInitial"].(map[string]any); settings["audience"] != "selected" {
		t.Fatalf("expected selected audience, got %v", body["settingsInitial"])
	}
	selectedIDs, _ := body["selectedStudentIds"].([]any)
	if len(selectedIDs) != 1 || selectedIDs[0] != rosterStudentID {
		t.Fatalf("expected selected student %s, got %v", rosterStudentID, body["selectedStudentIds"])
	}
	st, body = inst.postForm("/api/actions/quiz-delete", map[string]string{"quizId": selectedQuizID})
	assertStatus(t, "quiz-delete selected", st, 200, body)

	st, body = inst.postForm("/api/actions/quiz-add-question", map[string]string{
		"quizId":        quizID,
		"questionText":  "What is 2+2?",
		"points":        "2",
		"option1":       "3",
		"option2":       "4",
		"option3":       "5",
		"correctOption": "1",
	})
	assertStatus(t, "quiz-add-question 1", st, 200, body)

	st, body = inst.postForm("/api/actions/quiz-add-question", map[string]string{
		"quizId":        quizID,
		"questionText":  "What is 3+3?",
		"points":        "3",
		"option1":       "5",
		"option2":       "6",
		"correctOption": "1",
	})
	assertStatus(t, "quiz-add-question 2", st, 200, body)

	st, body = inst.getJSON("/api/instructor/quizzes")
	assertStatus(t, "GET /api/instructor/quizzes", st, 200, body)
	st, body = inst.getJSON("/api/instructor/quizzes/" + quizID)
	assertStatus(t, "GET /api/instructor/quizzes/{quizId}", st, 200, body)

	st, body = inst.postForm("/api/actions/quiz-publish", map[string]string{
		"quizId": quizID,
		"status": "published",
	})
	assertStatus(t, "quiz-publish", st, 200, body)

	// Move quiz start_at into the past so the student can immediately start it.
	if _, err := database.Pool.Exec(ctx, `UPDATE quizzes SET start_at = now() - interval '1 minute' WHERE id = $1::uuid`, quizID); err != nil {
		t.Fatalf("backdate quiz start_at: %v", err)
	}

	st, body = inst.getJSON("/api/exam/quiz/" + quizID + "/simulate")
	assertStatus(t, "GET /api/exam/quiz/{quizId}/simulate", st, 200, body)

	// 7. Student takes the quiz
	st, body = stud.getJSON("/api/student/quizzes")
	assertStatus(t, "GET /api/student/quizzes", st, 200, body)
	st, body = stud.getJSON("/api/exam/quiz/" + quizID + "/lobby")
	assertStatus(t, "GET /api/exam/quiz/{quizId}/lobby", st, 200, body)

	st, body = stud.postJSON("/api/quizzes/"+quizID+"/start", map[string]any{})
	assertStatus(t, "POST /api/quizzes/{quizId}/start", st, 200, body)
	attemptID, _ := body["attemptId"].(string)
	if attemptID == "" {
		t.Fatalf("expected attemptId from start quiz, got %v", body)
	}

	st, body = stud.getJSON("/api/exam/quiz/" + quizID + "/take")
	assertStatus(t, "GET /api/exam/quiz/{quizId}/take", st, 200, body)
	st, body = stud.getJSON("/api/quizzes/" + quizID + "/attempt-data")
	assertStatus(t, "GET /api/quizzes/{quizId}/attempt-data", st, 200, body)

	questions, _ := body["questions"].([]any)
	if len(questions) < 2 {
		t.Fatalf("expected 2 questions in attempt-data, got %v", body)
	}
	q1, _ := questions[0].(map[string]any)
	q1ID, _ := q1["id"].(string)
	q1Opts, _ := q1["options"].([]any)
	q1Opt, _ := q1Opts[1].(map[string]any)
	q1OptID, _ := q1Opt["id"].(string)

	q2, _ := questions[1].(map[string]any)
	q2ID, _ := q2["id"].(string)
	q2Opts, _ := q2["options"].([]any)
	q2Opt, _ := q2Opts[1].(map[string]any)
	q2OptID, _ := q2Opt["id"].(string)

	st, body = stud.postJSON("/api/attempts/"+attemptID+"/answer", map[string]any{
		"questionId":     q1ID,
		"optionId":       q1OptID,
		"responseTimeMs": 1200,
	})
	assertStatus(t, "POST /api/attempts/{attemptId}/answer q1", st, 200, body)

	st, body = stud.postJSON("/api/attempts/"+attemptID+"/answer", map[string]any{
		"questionId":     q2ID,
		"optionId":       q2OptID,
		"responseTimeMs": 1500,
	})
	assertStatus(t, "POST /api/attempts/{attemptId}/answer q2", st, 200, body)

	st, body = stud.postJSON("/api/attempts/"+attemptID+"/events", map[string]any{
		"events": []map[string]any{
			{"type": "window_blur", "details": map[string]any{"reason": "test"}},
		},
	})
	assertStatus(t, "POST /api/attempts/{attemptId}/events", st, 204, body)

	st, body = stud.getJSON("/api/attempts/" + attemptID + "/deadline")
	assertStatus(t, "GET /api/attempts/{attemptId}/deadline", st, 200, body)

	st, body = stud.postJSON("/api/attempts/"+attemptID+"/submit", map[string]any{})
	assertStatus(t, "POST /api/attempts/{attemptId}/submit", st, 200, body)
	if body["attemptId"] != attemptID {
		t.Fatalf("expected submitted attemptId=%s, got %v", attemptID, body)
	}

	st, body = stud.getJSON("/api/exam/quiz/" + quizID + "/submitted?attemptId=" + attemptID)
	assertStatus(t, "GET /api/exam/quiz/{quizId}/submitted", st, 200, body)

	// 8. Results & Instructor grading
	st, body = stud.getJSON("/api/student/results")
	assertStatus(t, "GET /api/student/results", st, 200, body)
	st, body = stud.getJSON("/api/student/results/" + attemptID)
	assertStatus(t, "GET /api/student/results/{attemptId}", st, 200, body)
	if att, ok := body["attempt"].(map[string]any); !ok || att["score"] != float64(5) {
		t.Fatalf("expected result score=5, got %v", body["attempt"])
	}

	st, body = inst.getJSON("/api/instructor/results")
	assertStatus(t, "GET /api/instructor/results", st, 200, body)
	st, body = inst.getJSON("/api/instructor/quizzes/" + quizID + "/results")
	assertStatus(t, "GET /api/instructor/quizzes/{quizId}/results", st, 200, body)
	st, body = inst.getJSON("/api/instructor/quizzes/" + quizID + "/review/" + attemptID)
	assertStatus(t, "GET /api/instructor/quizzes/{quizId}/review/{attemptId}", st, 200, body)
	st, body = inst.getJSON("/api/quizzes/" + quizID + "/stats")
	assertStatus(t, "GET /api/quizzes/{quizId}/stats", st, 200, body)

	st, _ = inst.do("GET", "/api/quizzes/"+quizID+"/export", nil, "")
	if st != 200 {
		t.Fatalf("export csv status=%d", st)
	}
	st, _ = inst.do("GET", "/api/quizzes/"+quizID+"/logs", nil, "")
	if st != 200 {
		t.Fatalf("logs csv status=%d", st)
	}
	st, _ = inst.do("GET", "/api/quizzes/"+quizID+"/complaints/export", nil, "")
	if st != 200 {
		t.Fatalf("complaints export csv status=%d", st)
	}

	// 9. Complaints workflow
	st, body = stud.getJSON("/api/student/complaints/quizzes")
	assertStatus(t, "GET /api/student/complaints/quizzes", st, 200, body)
	st, body = stud.postForm("/api/actions/complaint-create", map[string]string{
		"quizId":       quizID,
		"message":      "Please check my answer on question 2.",
		"trollWarning": "true",
	})
	assertStatus(t, "complaint-create", st, 200, body)

	st, body = stud.getJSON("/api/student/complaints")
	assertStatus(t, "GET /api/student/complaints", st, 200, body)
	st, body = inst.getJSON("/api/instructor/complaints")
	assertStatus(t, "GET /api/instructor/complaints", st, 200, body)
	complaints, _ := body["complaints"].([]any)
	if len(complaints) == 0 {
		t.Fatalf("expected complaint in /api/instructor/complaints, got %v", body)
	}
	comp, _ := complaints[0].(map[string]any)
	compID, _ := comp["id"].(string)

	st, body = inst.getJSON("/api/instructor/complaints/" + compID)
	assertStatus(t, "GET /api/instructor/complaints/{complaintId}", st, 200, body)
	st, body = stud.getJSON("/api/student/complaints/" + compID)
	assertStatus(t, "GET /api/student/complaints/{complaintId}", st, 200, body)

	st, body = inst.postForm("/api/actions/complaint-send", map[string]string{
		"complaintId": compID,
		"message":     "Reviewed and graded.",
	})
	assertStatus(t, "complaint-send", st, 200, body)

	st, body = inst.postForm("/api/actions/complaint-set-status", map[string]string{
		"complaintId": compID,
		"status":      "closed",
	})
	assertStatus(t, "complaint-set-status", st, 200, body)

	// 10. Leaderboard, Notifications, Locale, Profile/Settings
	st, body = stud.postForm("/api/actions/leaderboard-join", map[string]string{
		"displayName": "E2E Star",
	})
	assertStatus(t, "leaderboard-join", st, 200, body)
	st, body = stud.postForm("/api/actions/leaderboard-update-name", map[string]string{
		"displayName": "E2E Star 2",
	})
	assertStatus(t, "leaderboard-update-name", st, 200, body)
	st, body = stud.postJSON("/api/actions/locale", map[string]any{"locale": "ar"})
	assertStatus(t, "locale ar", st, 200, body)
	st, body = stud.postJSON("/api/actions/locale", map[string]any{"locale": "en"})
	assertStatus(t, "locale en", st, 200, body)

	st, body = inst.getJSON("/api/complaints/unread")
	assertStatus(t, "GET /api/complaints/unread", st, 200, body)
	st, body = stud.getJSON("/api/student/history")
	assertStatus(t, "GET /api/student/history", st, 200, body)
	st, body = stud.getJSON("/api/notifications?page=1")
	assertStatus(t, "GET /api/notifications", st, 200, body)
	st, body = stud.getJSON("/api/leaderboard?page=1")
	assertStatus(t, "GET /api/leaderboard", st, 200, body)

	st, body = stud.postJSON("/api/actions/notifications-mark-all-read", map[string]any{})
	assertStatus(t, "notifications-mark-all-read", st, 200, body)
	st, body = stud.postJSON("/api/actions/leaderboard-leave", map[string]any{})
	assertStatus(t, "leaderboard-leave", st, 200, body)

	for _, p := range []string{
		"/api/student/leaderboard",
		"/api/instructor/leaderboard",
		"/api/student/notifications",
		"/api/instructor/notifications",
		"/api/student/profile",
		"/api/instructor/profile",
		"/api/student/settings",
		"/api/instructor/settings",
	} {
		if strings.HasPrefix(p, "/api/student/") {
			st, body = stud.getJSON(p)
		} else {
			st, body = inst.getJSON(p)
		}
		assertStatus(t, "GET "+p, st, 200, body)
	}

	// 11. Quiz duplicate & delete, class remove student/instructor & delete
	st, body = inst.postForm("/api/actions/quiz-duplicate", map[string]string{"quizId": quizID})
	assertStatus(t, "quiz-duplicate", st, 200, body)
	dupRedir, _ := body["redirect"].(string)
	dupQuizID := strings.TrimPrefix(dupRedir, "/instructor/quizzes/")
	if idx := strings.Index(dupQuizID, "?"); idx >= 0 {
		dupQuizID = dupQuizID[:idx]
	}
	st, body = inst.postForm("/api/actions/quiz-delete", map[string]string{"quizId": dupQuizID})
	assertStatus(t, "quiz-delete", st, 200, body)

	st, body = stud.postForm("/api/actions/class-leave", map[string]string{"classId": classID})
	assertStatus(t, "class-leave", st, 200, body)

	// Attempting to delete a class with quiz attempts should be rejected.
	st, body = inst.postForm("/api/actions/class-delete", map[string]string{"classId": classID})
	if st != 200 || body["error"] == nil {
		t.Fatalf("expected class-delete guard error when attempts exist, got st=%d body=%v", st, body)
	}

	// Creating and deleting an empty class should succeed.
	st, body = inst.postForm("/api/actions/class-create", map[string]string{"name": "E2E Empty Class"})
	assertStatus(t, "class-create empty", st, 200, body)
	emptyRedir, _ := body["redirect"].(string)
	emptyClassID := strings.TrimSuffix(strings.TrimPrefix(emptyRedir, "/instructor/classes/"), "?created=1")
	createdClassIDs = append(createdClassIDs, emptyClassID)

	st, body = inst.postForm("/api/actions/class-delete", map[string]string{"classId": emptyClassID})
	assertStatus(t, "class-delete empty", st, 200, body)
}
