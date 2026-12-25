export type EventSeverity = "info" | "notice" | "alert";

export function describeAttemptEvent(
  type: string,
  details: unknown
): { title: string; description: string; severity: EventSeverity } {
  const data =
    details && typeof details === "object"
      ? (details as Record<string, unknown>)
      : {};
  const seconds = (ms: unknown) => Math.max(0, Math.round(Number(ms || 0) / 1000));

  switch (type) {
    case "tab_hidden":
      return {
        title: "Left the quiz tab",
        description: "The student switched to another tab or minimized the window.",
        severity: "notice",
      };
    case "tab_visible":
      return {
        title: "Returned to the quiz tab",
        description:
          Number(data.hiddenDurationMs) > 0
            ? `The student came back after being away for about ${seconds(data.hiddenDurationMs)} seconds.`
            : "The student came back to the quiz tab.",
        severity: "info",
      };
    case "window_blur":
      return {
        title: "Quiz window lost focus",
        description: "The student clicked outside the quiz window or another app took focus.",
        severity: "notice",
      };
    case "window_focus":
      return {
        title: "Quiz window focused",
        description: "The student returned focus to the quiz window.",
        severity: "info",
      };
    case "fullscreen_exit":
      return {
        title: "Left fullscreen",
        description: "The student exited fullscreen mode during the quiz.",
        severity: "notice",
      };
    case "page_hide":
      return {
        title: "Left or refreshed the quiz page",
        description: "The page was closed, refreshed, or the student navigated away.",
        severity: "notice",
      };
    case "online":
      return {
        title: "Internet connection restored",
        description: "The device reconnected to the internet.",
        severity: "info",
      };
    case "offline":
      return {
        title: "Internet connection lost",
        description: "The device went offline during the quiz.",
        severity: "notice",
      };
    case "copy_attempt":
      return {
        title: "Copy was blocked",
        description:
          data.method === "drag"
            ? "The student tried to drag content out of the quiz."
            : "The student tried to copy quiz content.",
        severity: "alert",
      };
    case "paste_attempt":
      return {
        title: "Paste was blocked",
        description: "The student tried to paste content into the quiz.",
        severity: "alert",
      };
    case "cut_attempt":
      return {
        title: "Cut was blocked",
        description: "The student tried to cut quiz content.",
        severity: "alert",
      };
    case "context_menu":
      return {
        title: "Right-click was blocked",
        description: "The student opened the browser context menu.",
        severity: "notice",
      };
    case "shortcut_attempt": {
      const key = typeof data.key === "string" ? data.key : "a restricted key";
      return {
        title: "Restricted keyboard shortcut",
        description: `The student pressed ${key} (for example screen capture, print, save, developer tools, or copy/paste shortcuts).`,
        severity: "alert",
      };
    }
    case "answer_selected":
      return {
        title: "Answer selected",
        description: "The student picked an answer for a question.",
        severity: "info",
      };
    case "screenshot":
      return {
        title: "Screenshot captured",
        description: "An image snapshot was captured for this attempt.",
        severity: "notice",
      };
    default:
      return {
        title: type.replaceAll("_", " "),
        description: "An activity was recorded during the attempt.",
        severity: "info",
      };
  }
}
