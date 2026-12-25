export const ATTEMPT_EVENT_TYPES = [
  "tab_hidden",
  "tab_visible",
  "window_blur",
  "window_focus",
  "fullscreen_exit",
  "page_hide",
  "online",
  "offline",
  "copy_attempt",
  "paste_attempt",
  "cut_attempt",
  "context_menu",
  "shortcut_attempt",
  "answer_selected",
] as const;

export type AttemptEventType = (typeof ATTEMPT_EVENT_TYPES)[number];

export function isAttemptEventType(value: unknown): value is AttemptEventType {
  return (
    typeof value === "string" &&
    ATTEMPT_EVENT_TYPES.some((eventType) => eventType === value)
  );
}
