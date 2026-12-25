import { useEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import AuthFormSkeleton from "@/components/auth/auth-form-skeleton";
import { useSession } from "@/lib/session";
import { getSafeNextPath } from "@/lib/utils";

/** Resolves the signed-in dashboard after Clerk sign-in or sign-up. */
export default function AuthCallbackPage() {
  const { reload } = useSession();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    let cancelled = false;
    void (async () => {
      // Give the Clerk token provider a moment, then resolve the dashboard.
      for (let attempt = 0; attempt < 10; attempt += 1) {
        const session = await reload();
        if (cancelled) return;
        if (session?.authenticated && session.user) {
          const next = getSafeNextPath(searchParams.get("next"));
          const base =
            session.dashboardPath ??
            (session.profile?.role === "instructor" ? "/instructor" : "/student");
          const destination = next ?? (session.profileComplete ? base : `${base}/profile`);
          navigate(destination, { replace: true });
          return;
        }
        await new Promise((resolve) => window.setTimeout(resolve, 400));
      }
      if (!cancelled) navigate("/login", { replace: true });
    })();
    return () => {
      cancelled = true;
    };
  }, [navigate, reload, searchParams]);

  return <AuthFormSkeleton />;
}
