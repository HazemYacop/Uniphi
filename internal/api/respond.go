package api

import (
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"strings"

	"github.com/jackc/pgx/v5/pgconn"
)

var uuidPattern = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$`)

func isUUID(value string) bool {
	return uuidPattern.MatchString(value)
}

func writeJSON(w http.ResponseWriter, status int, data any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "private, no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(data)
}

func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]any{"error": message})
}

func writeRawJSON(w http.ResponseWriter, status int, data json.RawMessage) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "private, no-store")
	w.WriteHeader(status)
	if len(data) == 0 {
		_, _ = w.Write([]byte("null"))
		return
	}
	_, _ = w.Write(data)
}

// writeResult returns the same state shape the Next.js server actions used.
func writeResult(w http.ResponseWriter, data map[string]any) {
	if data == nil {
		data = map[string]any{}
	}
	if _, ok := data["error"]; !ok {
		data["error"] = nil
	}
	if _, ok := data["success"]; !ok {
		data["success"] = nil
	}
	writeJSON(w, http.StatusOK, data)
}

func resultError(w http.ResponseWriter, message string) {
	writeResult(w, map[string]any{"error": message})
}

func resultSuccess(w http.ResponseWriter, message string) {
	writeResult(w, map[string]any{"success": message})
}

// dbMessage returns the PostgreSQL error text, including the RAISE message.
func dbMessage(err error) string {
	if err == nil {
		return ""
	}
	return err.Error()
}

func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		return pgErr.Code == "23505"
	}
	message := strings.ToLower(dbMessage(err))
	return strings.Contains(message, "23505") || strings.Contains(message, "duplicate key")
}

func messageHas(message string, parts ...string) bool {
	for _, part := range parts {
		if strings.Contains(message, part) {
			return true
		}
	}
	return false
}

func nullString(value string) any {
	if strings.TrimSpace(value) == "" {
		return nil
	}
	return value
}
