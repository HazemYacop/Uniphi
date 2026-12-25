"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { Bell, CheckCheck, LoaderCircle, Settings2, X } from "@/components/ui/icons";
import { markNotificationsReadAction } from "@/lib/actions/notifications";
import type { DashboardNotification } from "@/lib/notifications";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast-provider";
import { apiFetch } from "@/lib/api";

type NotificationCenterProps = {
  initialNotifications: DashboardNotification[];
  notificationsHref?: string;
};

export default function NotificationCenter({
  initialNotifications,
  notificationsHref = "/student/notifications",
}: NotificationCenterProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const readAttemptedRef = useRef(new Set<string>());
  const [notifications, setNotifications] = useState(initialNotifications);
  const [phase, setPhase] = useState<"closed" | "open" | "closing">("closed");
  const [error, setError] = useState<string | null>(null);
  const [loadedPage, setLoadedPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);
  const closeTimerRef = useRef<number | null>(null);
  const animationTimerRef = useRef<number | null>(null);
  const { showToast } = useToast();
  const open = phase === "open";
  const mounted = phase !== "closed";
  const unreadCount = notifications.filter((item) => !item.read_at).length;

  const clearTimers = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (animationTimerRef.current !== null) {
      window.clearTimeout(animationTimerRef.current);
      animationTimerRef.current = null;
    }
  }, []);

  const closeCenter = useCallback(() => {
    if (phase !== "open") {
      return;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setPhase("closing");
    animationTimerRef.current = window.setTimeout(() => {
      setPhase("closed");
      animationTimerRef.current = null;
    }, 180);
  }, [phase]);

  const markRead = useCallback(
    async (ids: string[]) => {
      const unreadIds = ids.filter((id) =>
        notifications.some((item) => item.id === id && !item.read_at)
      );
      if (!unreadIds.length) {
        return;
      }

      const previous = notifications;
      const readAt = new Date().toISOString();
      setNotifications((current) =>
        current.map((item) =>
          unreadIds.includes(item.id) ? { ...item, read_at: readAt } : item
        )
      );
      setError(null);
      const result = await markNotificationsReadAction(unreadIds);
      if (result.error) {
        setNotifications((current) =>
          current.map((item) => {
            if (!unreadIds.includes(item.id)) {
              return item;
            }
            return previous.find((oldItem) => oldItem.id === item.id) ?? item;
          })
        );
        setError(result.error);
        showToast(result.error, "error");
      }
    },
    [notifications, showToast]
  );

  const loadOlderNotifications = useCallback(async () => {
    if (loadingMoreRef.current || !hasMore) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const response = await apiFetch(
        `/api/notifications?page=${loadedPage + 1}`,
        { cache: "no-store" }
      );
      if (!response.ok) return;
      const data = (await response.json()) as {
        notifications?: DashboardNotification[];
        page?: number;
        pageCount?: number;
      };
      const older = data.notifications ?? [];
      setNotifications((current) => {
        const known = new Set(current.map((item) => item.id));
        return [...current, ...older.filter((item) => !known.has(item.id))];
      });
      const nextPage = data.page ?? loadedPage + 1;
      setLoadedPage(nextPage);
      setHasMore(nextPage < (data.pageCount ?? nextPage));
    } catch {
      // The list keeps what it already has when the request fails.
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [hasMore, loadedPage]);

  useEffect(() => {
    if (!open) {
      readAttemptedRef.current.clear();
      return;
    }

    const unreadIds = notifications
      .filter(
        (item) => !item.read_at && !readAttemptedRef.current.has(item.id)
      )
      .map((item) => item.id);
    if (unreadIds.length) {
      unreadIds.forEach((id) => readAttemptedRef.current.add(id));
      void markRead(unreadIds);
    }
  }, [markRead, notifications, open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    function closeOutside(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) {
        closeCenter();
      }
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        closeCenter();
      }
    }

    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [closeCenter, open]);

  useEffect(() => clearTimers, [clearTimers]);

  return (
    <div
      ref={containerRef}
      className="relative"
      onMouseEnter={() => {
        if (closeTimerRef.current !== null) {
          window.clearTimeout(closeTimerRef.current);
          closeTimerRef.current = null;
        }
        if (phase === "closing") {
          clearTimers();
          setPhase("open");
        }
      }}
      onMouseLeave={() => {
        if (open) {
          closeTimerRef.current = window.setTimeout(closeCenter, 1000);
        }
      }}
    >
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="relative size-10 shrink-0 rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`}
        aria-expanded={open}
        aria-controls="notification-submenu"
        onClick={() => {
          if (open) {
            closeCenter();
            return;
          }
          clearTimers();
          setPhase("open");
        }}
      >
        <Bell className="size-[22px]" strokeWidth={1.9} aria-hidden="true" />
        {unreadCount ? (
          <span className="absolute end-1.5 top-1.5 size-2.5 rounded-full border-2 border-background bg-destructive" />
        ) : null}
      </Button>

      {mounted ? (
        <div className="absolute end-0 top-full z-50 w-[min(19rem,calc(100vw-2rem))] pt-2">
          <section
            id="notification-submenu"
            aria-label="Notifications"
            className={`${phase === "closing" ? "profile-menu-exit" : "profile-menu-enter"} overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-[var(--shadow-lift)]`}
          >
          <header className="flex items-center justify-between gap-3 border-b border-border px-3 py-2.5">
            <div className="flex items-center gap-2">
              <Bell className="size-[18px]" aria-hidden="true" />
              <h2 className="text-sm font-semibold">Notifications</h2>
            </div>
            <div className="flex items-center gap-1">
              {unreadCount ? (
                <span className="text-xs text-muted-foreground">
                  {unreadCount} unread
                </span>
              ) : null}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8"
                aria-label="Close notifications"
                onClick={closeCenter}
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            </div>
          </header>

          {error ? (
            <p role="alert" className="border-b border-border px-4 py-3 text-sm text-destructive">
              {error}
            </p>
          ) : null}

          <div
            className="max-h-[min(50dvh,20rem)] overflow-y-auto"
            onScroll={(event) => {
              const target = event.currentTarget;
              if (
                target.scrollTop + target.clientHeight >=
                target.scrollHeight - 48
              ) {
                void loadOlderNotifications();
              }
            }}
          >
            {notifications.length ? (
              <ul className="divide-y divide-border">
                {notifications.map((item) => (
                  <li key={item.id}>
                    <div
                      className={`px-3 py-2.5 ${item.read_at ? "" : "bg-muted/50"}`}
                    >
                      <div className="flex items-start gap-3">
                        {!item.read_at ? (
                          <span
                            className="mt-2 size-2 shrink-0 rounded-full bg-red-600"
                            aria-hidden="true"
                          />
                        ) : (
                          <span className="mt-2 size-2 shrink-0" aria-hidden="true" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="font-medium">{item.title}</p>
                          <p className="mt-1 text-sm leading-5 text-muted-foreground">
                            {item.body}
                          </p>
                          <time
                            className="mt-2 block text-xs text-muted-foreground"
                            dateTime={item.created_at}
                          >
                            {new Intl.DateTimeFormat("en", {
                              dateStyle: "medium",
                              timeStyle: "short",
                            }).format(new Date(item.created_at))}
                          </time>
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 py-10 text-center text-sm text-muted-foreground">
                You&apos;re all caught up.
              </p>
            )}
            {loadingMore ? (
              <p className="flex items-center justify-center gap-2 border-t border-border px-4 py-3 text-xs text-muted-foreground">
                <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                Loading older notifications
              </p>
            ) : null}
          </div>

          <div className="flex items-center gap-1 border-t border-border p-2">
            <Link
              href={notificationsHref}
              onClick={closeCenter}
              className="inline-flex min-h-8 flex-1 items-center justify-center gap-2 rounded-lg px-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <Settings2 className="size-4" aria-hidden="true" />
              Preferences
            </Link>
            {unreadCount ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full gap-2"
                onClick={() =>
                  void markRead(
                    notifications
                      .filter((item) => !item.read_at)
                      .map((item) => item.id)
                  )
                }
              >
                <CheckCheck className="size-4" aria-hidden="true" />
                Mark all read
              </Button>
            ) : null}
          </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
