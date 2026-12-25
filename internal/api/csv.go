package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
)

func csvCell(value string) string {
	safe := value
	trimmed := strings.TrimLeft(safe, "\t\r ")
	if strings.HasPrefix(trimmed, "=") || strings.HasPrefix(trimmed, "+") ||
		strings.HasPrefix(trimmed, "-") || strings.HasPrefix(trimmed, "@") {
		safe = "'" + safe
	}
	return `"` + strings.ReplaceAll(safe, `"`, `""`) + `"`
}

func writeCSV(w http.ResponseWriter, filename string, header []string, rows [][]string) {
	var builder strings.Builder
	all := make([][]string, 0, len(rows)+1)
	all = append(all, header)
	all = append(all, rows...)
	for index, row := range all {
		cells := make([]string, len(row))
		for cellIndex, cell := range row {
			cells[cellIndex] = csvCell(cell)
		}
		if index > 0 {
			builder.WriteString("\r\n")
		}
		builder.WriteString(strings.Join(cells, ","))
	}
	builder.WriteString("\r\n")
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, filename))
	w.Header().Set("Cache-Control", "private, no-store")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte("\uFEFF" + builder.String()))
}

// describeAttemptEvent mirrors lib/anticheat/describe-event.ts.
func describeAttemptEvent(eventType string, details json.RawMessage) (title, description, severity string) {
	data := map[string]any{}
	if len(details) > 0 {
		_ = json.Unmarshal(details, &data)
	}
	seconds := func(value any) int {
		number, _ := value.(float64)
		if number < 0 {
			number = 0
		}
		return int(number/1000 + 0.5)
	}
	switch eventType {
	case "tab_hidden":
		return "Left the quiz tab", "The student switched to another tab or minimized the window.", "notice"
	case "tab_visible":
		if ms, ok := data["hiddenDurationMs"].(float64); ok && ms > 0 {
			return "Returned to the quiz tab", fmt.Sprintf("The student came back after being away for about %d seconds.", seconds(ms)), "info"
		}
		return "Returned to the quiz tab", "The student came back to the quiz tab.", "info"
	case "window_blur":
		return "Quiz window lost focus", "The student clicked outside the quiz window or another app took focus.", "notice"
	case "window_focus":
		return "Quiz window focused", "The student returned focus to the quiz window.", "info"
	case "fullscreen_exit":
		return "Left fullscreen", "The student exited fullscreen mode during the quiz.", "notice"
	case "page_hide":
		return "Left or refreshed the quiz page", "The page was closed, refreshed, or the student navigated away.", "notice"
	case "online":
		return "Internet connection restored", "The device reconnected to the internet.", "info"
	case "offline":
		return "Internet connection lost", "The device went offline during the quiz.", "notice"
	case "copy_attempt":
		if data["method"] == "drag" {
			return "Copy was blocked", "The student tried to drag content out of the quiz.", "alert"
		}
		return "Copy was blocked", "The student tried to copy quiz content.", "alert"
	case "paste_attempt":
		return "Paste was blocked", "The student tried to paste content into the quiz.", "alert"
	case "cut_attempt":
		return "Cut was blocked", "The student tried to cut quiz content.", "alert"
	case "context_menu":
		return "Right-click was blocked", "The student opened the browser context menu.", "notice"
	case "shortcut_attempt":
		key := "a restricted key"
		if typed, ok := data["key"].(string); ok && typed != "" {
			key = typed
		}
		return "Restricted keyboard shortcut", fmt.Sprintf("The student pressed %s (for example screen capture, print, save, developer tools, or copy/paste shortcuts).", key), "alert"
	case "answer_selected":
		return "Answer selected", "The student picked an answer for a question.", "info"
	case "screenshot":
		return "Screenshot captured", "An image snapshot was captured for this attempt.", "notice"
	default:
		return strings.ReplaceAll(eventType, "_", " "), "An activity was recorded during the attempt.", "info"
	}
}
