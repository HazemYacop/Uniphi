import { useSearchParams } from "react-router-dom";
import NotificationsClient from "@/components/dashboard/notifications-client";
import { PageLoading } from "@/components/layout/loading";
import { usePageData } from "@/lib/use-page-data";
import { createTranslator, getLocaleSync } from "@/lib/i18n";
import type { DashboardNotification } from "@/lib/notifications";

type NotificationsData = {
  notifications: DashboardNotification[];
  totalCount: number;
  unreadCount: number;
  currentPage: number;
  pageCount: number;
};

export default function InstructorNotificationsPage() {
  const [searchParams] = useSearchParams();
  const parsed = Number.parseInt(searchParams.get("page") ?? "1", 10);
  const page = Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
  const { data, loading, error, reload } = usePageData<NotificationsData>(
    `/api/instructor/notifications?page=${page}`
  );
  const locale = getLocaleSync();
  const t = createTranslator(locale);

  if (loading) return <PageLoading />;
  if (error || !data) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-center">
        <p className="font-semibold text-destructive">{error ?? "Could not load notifications."}</p>
        <button
          type="button"
          className="mt-4 h-10 cursor-pointer rounded-xl border border-border bg-background px-4 text-sm font-medium hover:bg-muted"
          onClick={reload}
        >
          Try again
        </button>
      </div>
    );
  }

  return (
    <NotificationsClient
      notifications={data.notifications ?? []}
      unreadCount={data.unreadCount ?? 0}
      currentPage={data.currentPage ?? 1}
      pageCount={data.pageCount ?? 1}
      basePath="/instructor/notifications"
      locale={locale}
      role="instructor"
      strings={{
        title: t("notifications.title"),
        subtitle: t("notifications.subtitle"),
        workspace: t("nav.workspace"),
        all: t("notifications.all"),
        unread: t("notifications.unread"),
        unreadTab: t("notifications.unreadTab"),
        caughtUp: t("notifications.caughtUp"),
        markAllRead: t("notifications.markAllRead"),
        empty: t("notifications.empty"),
      }}
    />
  );
}
