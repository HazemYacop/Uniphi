package api

import "net/http"

// Register adds every API route to the mux.
func (s *Server) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/server-time", s.handleServerTime)
	mux.HandleFunc("GET /api/session", s.handleSession)
	mux.HandleFunc("GET /api/shell", s.protected(s.handleShell))

	// Auth-aware REST endpoints.
	mux.HandleFunc("POST /api/quizzes/{quizId}/start", s.protected(s.handleStartQuiz))
	mux.HandleFunc("GET /api/quizzes/{quizId}/attempt-data", s.protected(s.handleAttemptData))
	mux.HandleFunc("GET /api/quizzes/{quizId}/stats", s.protected(s.handleQuizStats))
	mux.HandleFunc("GET /api/quizzes/{quizId}/logs", s.protected(s.handleQuizLogsExport))
	mux.HandleFunc("GET /api/quizzes/{quizId}/export", s.protected(s.handleQuizExport))
	mux.HandleFunc("GET /api/quizzes/{quizId}/complaints/export", s.protected(s.handleComplaintsExport))
	mux.HandleFunc("GET /api/attempts/{attemptId}/deadline", s.protected(s.handleAttemptDeadline))
	mux.HandleFunc("POST /api/attempts/{attemptId}/answer", s.protected(s.handleSaveAnswer))
	mux.HandleFunc("POST /api/attempts/{attemptId}/events", s.protected(s.handleAttemptEvents))
	mux.HandleFunc("POST /api/attempts/{attemptId}/submit", s.protected(s.handleSubmitAttempt))
	mux.HandleFunc("GET /api/notifications", s.protected(s.handleNotificationsPage))
	mux.HandleFunc("GET /api/leaderboard", s.protected(s.handleLeaderboardPage))
	mux.HandleFunc("GET /api/complaints/unread", s.protected(s.handleComplaintsUnread))

	// Server action replacements.
	mux.HandleFunc("POST /api/actions/{action}", s.handleAction)

	// Page loaders.
	mux.HandleFunc("GET /api/student/overview", s.protected(s.handleStudentOverview))
	mux.HandleFunc("GET /api/student/classes", s.protected(s.handleStudentClasses))
	mux.HandleFunc("GET /api/student/classes/{classId}", s.protected(s.handleStudentClassDetail))
	mux.HandleFunc("GET /api/student/quizzes", s.protected(s.handleStudentQuizzes))
	mux.HandleFunc("GET /api/student/results", s.protected(s.handleStudentResults))
	mux.HandleFunc("GET /api/student/results/{attemptId}", s.protected(s.handleStudentResultDetail))
	mux.HandleFunc("GET /api/student/history", s.protected(s.handleStudentHistory))
	mux.HandleFunc("GET /api/student/profile", s.protected(s.handleProfilePage))
	mux.HandleFunc("GET /api/student/settings", s.protected(s.handleSettingsPage))
	mux.HandleFunc("GET /api/student/leaderboard", s.protected(s.handleLeaderboardPageData))
	mux.HandleFunc("GET /api/student/complaints", s.protected(s.handleStudentComplaints))
	mux.HandleFunc("GET /api/student/complaints/quizzes", s.protected(s.handleStudentComplaintQuizzes))
	mux.HandleFunc("GET /api/student/complaints/{complaintId}", s.protected(s.handleComplaintDetail))
	mux.HandleFunc("GET /api/student/notifications", s.protected(s.handleNotificationsPageData))

	mux.HandleFunc("GET /api/instructor/overview", s.protected(s.handleInstructorOverview))
	mux.HandleFunc("GET /api/instructor/classes", s.protected(s.handleInstructorClasses))
	mux.HandleFunc("GET /api/instructor/classes/{classId}", s.protected(s.handleInstructorClassDetail))
	mux.HandleFunc("GET /api/instructor/classes/{classId}/settings", s.protected(s.handleInstructorClassSettings))
	mux.HandleFunc("GET /api/instructor/quizzes", s.protected(s.handleInstructorQuizzes))
	mux.HandleFunc("GET /api/instructor/quizzes/{quizId}", s.protected(s.handleInstructorQuizDetail))
	mux.HandleFunc("GET /api/instructor/quizzes/{quizId}/results", s.protected(s.handleInstructorQuizResults))
	mux.HandleFunc("GET /api/instructor/quizzes/{quizId}/review/{attemptId}", s.protected(s.handleInstructorReview))
	mux.HandleFunc("GET /api/instructor/results", s.protected(s.handleInstructorResults))
	mux.HandleFunc("GET /api/instructor/complaints", s.protected(s.handleInstructorComplaints))
	mux.HandleFunc("GET /api/instructor/complaints/{complaintId}", s.protected(s.handleComplaintDetail))
	mux.HandleFunc("GET /api/instructor/invitations", s.protected(s.handleInstructorInvitations))
	mux.HandleFunc("GET /api/instructor/notifications", s.protected(s.handleNotificationsPageData))
	mux.HandleFunc("GET /api/instructor/leaderboard", s.protected(s.handleLeaderboardPageData))
	mux.HandleFunc("GET /api/instructor/profile", s.protected(s.handleProfilePage))
	mux.HandleFunc("GET /api/instructor/settings", s.protected(s.handleSettingsPage))

	mux.HandleFunc("GET /api/exam/quiz/{quizId}/lobby", s.protected(s.handleQuizLobby))
	mux.HandleFunc("GET /api/exam/quiz/{quizId}/take", s.protected(s.handleQuizTake))
	mux.HandleFunc("GET /api/exam/quiz/{quizId}/submitted", s.protected(s.handleQuizSubmitted))
	mux.HandleFunc("GET /api/exam/quiz/{quizId}/simulate", s.protected(s.handleQuizSimulate))

	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		writeError(w, http.StatusNotFound, "Endpoint not found.")
	})
}
