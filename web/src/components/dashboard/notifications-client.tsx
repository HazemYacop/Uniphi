"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bell,
  BellRing,
  CalendarClock,
  CheckCheck,
  ClipboardCheck,
  Inbox,
  Loader2,
  Trophy,
  UserPlus,
} from "@/components/ui/icons";
import { markAllNotificationsReadAction } from "@/lib/actions/notifications";
import type { DashboardNotification } from "@/lib/notifications";
import { Button } from "@/components/ui/button";
import PaginationControls from "@/components/dashboard/pagination-controls";
import { cn } from "@/lib/utils";

type Strings = Record<string, string>;
type Role = "student" | "instructor";

const typeIcon: Record<string, typeof Bell> = {
  quiz_published: ClipboardCheck,
  quiz_rescheduled: CalendarClock,
  quiz_cancelled: ClipboardCheck,
  quiz_reminder: CalendarClock,
  quiz_submitted: ClipboardCheck,
  grade_released: Trophy,
  class_joined: UserPlus,
  new_complaint: BellRing,
  complaint_reply: BellRing,
  class_invite: UserPlus,
};

const ROLE_TYPES: Record<Role, string[]> = {
  student: [
    "quiz_published",
    "quiz_rescheduled",
    "quiz_cancelled",
    "quiz_reminder",
    "grade_released",
    "complaint_reply",
  ],
  instructor: ["quiz_submitted", "class_joined", "new_complaint", "class_invite"],
};

function relativeTime(iso: string, locale: string) {
  const value = new Date(iso);
  const diffMs = Date.now() - value.getTime();
  const minutes = Math.round(diffMs / 60_000);
  const formatter = new Intl.RelativeTimeFormat(locale === "ar" ? "ar" : "en", {
    numeric: "auto",
  });
  if (Math.abs(minutes) < 60) return formatter.format(-minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return formatter.format(-hours, "hour");
  const days = Math.round(hours / 24);
  if (Math.abs(days) < 30) return formatter.format(-days, "day");
  return value.toLocaleDateString(locale === "ar" ? "ar" : "en", {
    dateStyle: "medium",
  });
}

export default function NotificationsClient({
  notifications,
  unreadCount,
  currentPage,
  pageCount,
  basePath,
  locale,
  role,
  strings,
}: {
  notifications: DashboardNotification[];
  unreadCount: number;
  currentPage: number;
  pageCount: number;
  basePath: string;
  locale: string;
  role: Role;
  strings: Strings;
}) {
  const router = useRouter();
  const [markingAll, setMarkingAll] = useState(false);
  const [markError, setMarkError] = useState<string | null>(null);
  const [tab, setTab] = useState<"all" | "unread">("all");

  const markAll = async () => {
    setMarkingAll(true);
    setMarkError(null);
    const result = await markAllNotificationsReadAction();
    setMarkingAll(false);
    if (result.error) {
      setMarkError(result.error);
      return;
    }
    router.refresh();
  };

  const allowed = ROLE_TYPES[role];
  const visible = notifications.filter(
    (item) => allowed.includes(item.type) || !typeIcon[item.type]
  );
  const shown = tab === "unread" ? visible.filter((item) => !item.read_at) : visible;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-md border border-border bg-card text-primary">
            <Bell className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="display-title text-[1.625rem] sm:text-[1.875rem]">
              {strings.title}
            </h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {unreadCount > 0
                ? `${unreadCount} ${strings.unread}`
                : strings.caughtUp}
            </p>
          </div>
        </div>
        <div className="flex w-full flex-col items-stretch gap-2 sm:w-auto sm:flex-row sm:items-center">
          <Button
            type="button"
            variant="link"
            className="h-9 gap-2 self-start px-2 text-sm sm:self-auto"
            disabled={markingAll || unreadCount === 0}
            onClick={() => void markAll()}
          >
            {markingAll ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <CheckCheck className="size-4" aria-hidden="true" />
            )}
            {strings.markAllRead}
          </Button>
        </div>
      </header>

      {markError ? (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {markError}
        </p>
      ) : null}

      <section aria-label={strings.all}>
        <div
          role="tablist"
          className="relative mb-3 grid w-full grid-cols-2 gap-1 rounded-md border border-border bg-muted/60 p-1 sm:w-[22rem]"
        >
          <span
            aria-hidden="true"
            className="absolute inset-y-1 w-[calc(50%-0.375rem)] rounded-sm bg-card ring-1 ring-border transition-all duration-200 ease-out"
            style={{
              insetInlineStart:
                tab === "unread" ? "calc(50% + 0.125rem)" : "0.25rem",
            }}
          />
          {(
            [
              ["all", strings.all],
              ["unread", strings.unreadTab],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              onClick={() => setTab(value)}
              aria-selected={tab === value}
              className={cn(
                "relative z-10 min-h-8 cursor-pointer whitespace-nowrap rounded-sm px-4 text-sm font-medium transition-colors duration-200",
                tab === value
                  ? "text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {shown.length ? (
          <ul className="overflow-hidden rounded-lg border border-border bg-card">
            {shown.map((item, index) => {
              const Icon = typeIcon[item.type] ?? Bell;
              return (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    className={cn(
                      "group flex items-start gap-3 px-4 py-3 transition-colors hover:bg-muted/55",
                      index !== 0 && "border-t border-border",
                      !item.read_at && "bg-accent/35"
                    )}
                  >
                    <span
                      className={cn(
                        "grid size-9 shrink-0 place-items-center rounded-md",
                        item.read_at
                          ? "bg-muted text-muted-foreground"
                          : "bg-primary/12 text-primary"
                      )}
                    >
                      <Icon className="size-5" aria-hidden="true" />
                    </span>
                    <span className="flex min-w-0 flex-1 items-start gap-3">
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span
                            className={cn(
                              "min-w-0 break-words leading-6",
                              item.read_at ? "font-medium" : "font-semibold"
                            )}
                          >
                            {item.title}
                          </span>
                          {!item.read_at ? (
                            <span
                              className="size-2 shrink-0 rounded-full bg-primary"
                              aria-label={strings.unread}
                            />
                          ) : null}
                        </span>
                        <span className="mt-0.5 block break-words text-sm leading-6 text-muted-foreground">
                          {item.body}
                        </span>
                      </span>
                      <time
                        dateTime={item.created_at}
                        className="shrink-0 whitespace-nowrap pt-1 text-xs text-muted-foreground"
                      >
                        {relativeTime(item.created_at, locale)}
                      </time>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="flex flex-col items-center rounded-2xl border border-dashed border-border px-6 py-16 text-center">
            <span className="grid size-12 place-items-center rounded-2xl bg-muted text-muted-foreground">
              <Inbox className="size-5" aria-hidden="true" />
            </span>
            <p className="mt-4 font-medium">{strings.empty}</p>
          </div>
        )}

        {pageCount > 1 ? (
          <div className="mt-5">
            <PaginationControls
              basePath={basePath}
              currentPage={currentPage}
              totalPages={pageCount}
            />
          </div>
        ) : null}
      </section>
    </div>
  );
}
