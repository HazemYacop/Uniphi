package api

import "net/http"

type actionFunc func(w http.ResponseWriter, r *http.Request, sess *Session, data *reqData)

func (s *Server) handleAction(w http.ResponseWriter, r *http.Request) {
	sess, err := s.authenticate(r)
	if err != nil {
		writeError(w, http.StatusUnauthorized, "Authentication required.")
		return
	}
	action := r.PathValue("action")
	handler, ok := s.actionMap()[action]
	if !ok {
		writeError(w, http.StatusNotFound, "Action not found.")
		return
	}
	data, err := parseRequest(r)
	if err != nil {
		resultError(w, "Could not read your request. Try again.")
		return
	}
	handler(w, r, sess, data)
}

func (s *Server) actionMap() map[string]actionFunc {
	return map[string]actionFunc{
		// Classes
		"class-create":               s.actionClassCreate,
		"class-join":                 s.actionClassJoin,
		"class-leave":                s.actionClassLeave,
		"class-update-name":          s.actionClassUpdateName,
		"class-update-background":    s.actionClassUpdateBackground,
		"class-update-requirements":  s.actionClassUpdateRequirements,
		"class-delete":               s.actionClassDelete,
		"class-remove-student":       s.actionClassRemoveStudent,
		"class-add-instructor":       s.actionClassAddInstructor,
		"class-cancel-invite":        s.actionClassCancelInvite,
		"class-respond-invite":       s.actionClassRespondInvite,
		"class-remove-instructor":    s.actionClassRemoveInstructor,
		"class-transfer-ownership":   s.actionClassTransferOwnership,

		// Quizzes
		"quiz-create":              s.actionQuizCreate,
		"quiz-update-settings":     s.actionQuizUpdateSettings,
		"quiz-update-grades":       s.actionQuizUpdateGrades,
		"quiz-release-grades":      s.actionQuizReleaseGrades,
		"quiz-add-question":        s.actionQuizAddQuestion,
		"quiz-update-question":     s.actionQuizUpdateQuestion,
		"quiz-change-correct-option": s.actionQuizChangeCorrectOption,
		"quiz-cancel-question":     s.actionQuizSetQuestionCancelled,
		"quiz-delete-question":     s.actionQuizDeleteQuestion,
		"quiz-reorder-questions":   s.actionQuizReorderQuestions,
		"quiz-duplicate":           s.actionQuizDuplicate,
		"quiz-import-questions":    s.actionQuizImportQuestions,
		"quiz-delete":              s.actionQuizDelete,
		"quiz-get-class-students":  s.actionQuizGetClassStudents,
		"quiz-publish":             s.actionQuizPublish,
		"quiz-grant-extra-time":    s.actionQuizGrantExtraTime,

		// Complaints
		"complaint-create":     s.actionComplaintCreate,
		"complaint-send":       s.actionComplaintSend,
		"complaint-set-status": s.actionComplaintSetStatus,
		"complaint-mark-read":  s.actionComplaintMarkRead,

		// Leaderboard
		"leaderboard-join":        s.actionLeaderboardJoin,
		"leaderboard-update-name": s.actionLeaderboardUpdateName,
		"leaderboard-leave":       s.actionLeaderboardLeave,

		// Notifications
		"notifications-mark-read":           s.actionNotificationsMarkRead,
		"notifications-mark-all-read":       s.actionNotificationsMarkAllRead,
		"notifications-update-preferences":  s.actionNotificationsUpdatePreferences,

		// Account and profile
		"account-delete":           s.actionAccountDelete,
		"email-change-request":     s.actionEmailChangeRequest,
		"email-change-verify":      s.actionEmailChangeVerify,
		"profile-upload-image":     s.actionProfileUploadImage,
		"profile-delete-image":     s.actionProfileDeleteImage,
		"profile-update":           s.actionProfileUpdate,
		"locale":                   s.actionLocale,
	}
}
