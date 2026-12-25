import type { ReactNode } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import DashboardShell from "@/components/dashboard/dashboard-shell";
import DashboardLayoutSkeleton from "@/components/dashboard/dashboard-layout-skeleton";
import type { ActiveAttemptInfo } from "@/components/dashboard/active-attempt-prompt";
import type { DashboardNotification } from "@/lib/notifications";
import { createTranslator } from "@/lib/i18n";
import { useSession } from "@/lib/session";
import { usePageData } from "@/lib/use-page-data";

type ShellData = {
  notifications: DashboardNotification[];
  complaintUnread: number;
  pendingInvites: number;
  activeAttempt: ActiveAttemptInfo | null;
  serverTime: string;
};

export default function DashboardLayout({ role }: { role: "student" | "instructor" }) {
  const { session, loading } = useSession();
  const location = useLocation();

  if (loading) {
    return <DashboardLayoutSkeleton role={role} />;
  }
  if (!session?.authenticated) {
    const next = `${location.pathname}${location.search}`;
    const loginUrl = next && next !== "/" ? `/login?next=${encodeURIComponent(next)}` : "/login";
    return <Navigate to={loginUrl} replace />;
  }
  const actualRole = session.profile?.role === "instructor" ? "instructor" : "student";
  if (actualRole !== role) {
    return <Navigate to={actualRole === "instructor" ? "/instructor" : "/student"} replace />;
  }
  return <DashboardChrome role={role}>{role === "student" ? <Outlet /> : <Outlet />}</DashboardChrome>;
}

function DashboardChrome({ role, children }: { role: "student" | "instructor"; children: ReactNode }) {
  const { session } = useSession();
  const { data: shell } = usePageData<ShellData>("/api/shell");

  const locale = session?.locale === "ar" ? "ar" : "en";
  const t = createTranslator(locale);
  const profile = session?.profile ?? null;
  const userName = profile?.full_name?.trim() || session?.user?.email || (role === "instructor" ? "Instructor" : "Student");

  return (
    <DashboardShell
      role={role}
      notifications={shell?.notifications ?? []}
      serverTime={shell?.serverTime ?? new Date().toISOString()}
      userName={userName}
      avatarUrl={profile?.avatar_url ?? null}
      profileComplete={Boolean(session?.profileComplete)}
      locale={locale}
      xp={Number(profile?.xp ?? 0)}
      activeAttempt={role === "student" ? shell?.activeAttempt ?? null : null}
      complaintUnread={shell?.complaintUnread ?? 0}
      pendingInvites={role === "instructor" ? shell?.pendingInvites ?? 0 : undefined}
      labels={{
        overview: t("nav.overview"),
        classes: t("nav.classes"),
        quizzes: t("nav.quizzes"),
        results: t("nav.results"),
        notifications: t("nav.notifications"),
        leaderboard: t("nav.leaderboard"),
        complaints: t("nav.complaints"),
        invitations: "Invitations",
        settings: t("nav.settings"),
        workspace: t("nav.workspace"),
        studentWorkspace: t("nav.studentWorkspace"),
        instructorWorkspace: t("nav.instructorWorkspace"),
        language: t("language.label"),
        profile: t("nav.profile"),
        theme: t("theme.label"),
        signOut: t("nav.signOut"),
      }}
    >
      {children}
    </DashboardShell>
  );
}
