import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { apiGet } from "./api";

export type SessionRole = "student" | "instructor";

export type SessionUser = {
  id: string;
  email: string | null;
  clerkUserId?: string;
};

export type SessionProfile = {
  id: string;
  role: SessionRole;
  full_name: string | null;
  student_id: string | null;
  avatar_url: string | null;
  created_at: string;
  xp: number;
};

export type SessionData = {
  authenticated: boolean;
  user: SessionUser | null;
  profile: SessionProfile | null;
  profileComplete?: boolean;
  dashboardPath?: string;
  locale: "en" | "ar";
  serverTime?: string;
};

export type SessionContextValue = {
  session: SessionData | null;
  loading: boolean;
  reload: () => Promise<SessionData | null>;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({
  ready,
  signOut,
  children,
}: {
  ready: boolean;
  signOut: () => Promise<void>;
  children: ReactNode;
}) {
  const [session, setSession] = useState<SessionData | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async (): Promise<SessionData | null> => {
    const result = await apiGet<SessionData>("/api/session");
    if (result.data) setSession(result.data);
    setLoading(false);
    return result.data;
  }, []);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    void reload().then(() => {
      if (!active) return;
    });
    const onRefresh = () => {
      void reload();
    };
    window.addEventListener("uniphi:refresh", onRefresh);
    return () => {
      active = false;
      window.removeEventListener("uniphi:refresh", onRefresh);
    };
  }, [ready, reload]);

  const value = useMemo<SessionContextValue>(
    () => ({ session, loading: loading || !ready, reload, signOut }),
    [session, loading, ready, reload, signOut]
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession must be used inside SessionProvider.");
  return value;
}

export function isProfileComplete(profile: SessionProfile | null): boolean {
  if (!profile) return false;
  return Boolean(
    profile.full_name?.trim() && (profile.role === "instructor" || profile.student_id?.trim())
  );
}

export function dashboardPathFor(role: SessionRole): string {
  return role === "instructor" ? "/instructor" : "/student";
}
