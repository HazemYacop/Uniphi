export const HAS_CLERK_KEY = Boolean(import.meta.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);
export const DEV_MODE = !HAS_CLERK_KEY;

export type DevUser = {
  id: string;
  email: string;
  name: string;
  role: "student" | "instructor";
};

export const DEFAULT_DEV_USER: DevUser = {
  id: "dev-student",
  email: "student@uniphi.local",
  name: "Dev Student",
  role: "student",
};

const DEV_STORAGE_KEY = "uniphi_dev_user";

let tokenProvider: (() => Promise<string | null>) | null = null;

export function setTokenProvider(provider: (() => Promise<string | null>) | null): void {
  tokenProvider = provider;
}

export function getDevUser(): DevUser | null {
  if (!DEV_MODE) return null;
  try {
    const raw = window.localStorage.getItem(DEV_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DevUser>;
    if (!parsed || typeof parsed.id !== "string" || !parsed.id) return null;
    return {
      id: parsed.id,
      email: parsed.email || `${parsed.id}@uniphi.local`,
      name: parsed.name || "Dev User",
      role: parsed.role === "instructor" ? "instructor" : "student",
    };
  } catch {
    return null;
  }
}

export function setDevUser(user: DevUser): void {
  try {
    window.localStorage.setItem(DEV_STORAGE_KEY, JSON.stringify(user));
  } catch {
    // Storage can be unavailable in private browsing.
  }
  window.dispatchEvent(new Event("uniphi:refresh"));
}

export function ensureDevUser(): DevUser {
  const existing = getDevUser();
  if (existing) return existing;
  setDevUser(DEFAULT_DEV_USER);
  return DEFAULT_DEV_USER;
}

export async function authHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (tokenProvider) {
    try {
      const token = await tokenProvider();
      if (token) headers.Authorization = `Bearer ${token}`;
    } catch {
      // The session may still be loading; the request goes out without a token.
    }
  }
  const dev = getDevUser();
  if (dev) {
    headers["X-Dev-User-Id"] = dev.id;
    headers["X-Dev-Email"] = dev.email;
    headers["X-Dev-Name"] = dev.name;
    headers["X-Dev-Role"] = dev.role;
  }
  return headers;
}

export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = {
    ...(await authHeaders()),
    ...((init.headers as Record<string, string> | undefined) ?? {}),
  };
  return fetch(input, { ...init, headers });
}

export type ApiResult<T> = { data: T | null; error: string | null; status: number };

export async function apiGet<T>(path: string): Promise<ApiResult<T>> {
  let response: Response;
  try {
    response = await apiFetch(path, { headers: { Accept: "application/json" } });
  } catch {
    return { data: null, error: "Network error. Check your connection and try again.", status: 0 };
  }
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const error =
      payload && typeof payload === "object" && "error" in payload
        ? String((payload as { error?: unknown }).error ?? "Request failed.")
        : "Request failed.";
    return { data: null, error, status: response.status };
  }
  return { data: payload as T, error: null, status: response.status };
}
