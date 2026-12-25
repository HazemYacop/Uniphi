import { authHeaders } from "@/lib/api";
import { navigate, refreshData } from "@/lib/nav";

export type ActionResult = {
  error: string | null;
  success: string | null;
  [key: string]: unknown;
};

/** Calls a Go server action endpoint and returns the JSON result. */
export async function runAction(
  action: string,
  input?: FormData | Record<string, unknown>
): Promise<any> {
  let headers: Record<string, string>;
  try {
    headers = await authHeaders();
  } catch {
    headers = {};
  }

  let body: BodyInit | undefined;
  if (typeof FormData !== "undefined" && input instanceof FormData) {
    body = input;
  } else if (input !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(input);
  }

  let response: Response;
  try {
    response = await fetch(`/api/actions/${action}`, { method: "POST", headers, body });
  } catch {
    return { error: "Network error. Check your connection and try again.", success: null };
  }

  let payload: Record<string, unknown> | null = null;
  try {
    const parsed = (await response.json()) as unknown;
    payload = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message =
      payload && typeof payload.error === "string" && payload.error
        ? payload.error
        : "Something went wrong. Try again.";
    return { error: message, success: null, ...(payload ?? {}) };
  }

  const result: ActionResult = {
    error: null,
    success: null,
    ...(payload ?? {}),
  };

  if (typeof result.redirect === "string" && result.redirect.startsWith("/")) {
    if (result.redirect.startsWith("/login?deleted=1")) {
      try {
        window.localStorage.removeItem("uniphi_dev_user");
      } catch {
        // Ignore storage errors.
      }
    }
    navigate(result.redirect, { replace: true });
  }

  refreshData();
  return result;
}
