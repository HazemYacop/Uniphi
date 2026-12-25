/** Reads a user-facing message from a Clerk error object. */
export function getClerkErrorMessage(error: unknown, fallback: string) {
  if (error && typeof error === "object") {
    const record = error as {
      errors?: Array<{
        message?: string;
        longMessage?: string;
        code?: string;
      }>;
      message?: string;
    };
    const first = record.errors?.[0];
    if (first?.longMessage) return first.longMessage;
    if (first?.message) return first.message;
    if (record.message) return record.message;
  }
  return fallback;
}

/** Reads the Clerk error code (for example "form_password_incorrect"). */
export function getClerkErrorCode(error: unknown) {
  if (error && typeof error === "object") {
    const record = error as { errors?: Array<{ code?: string }> };
    return record.errors?.[0]?.code ?? "";
  }
  return "";
}
