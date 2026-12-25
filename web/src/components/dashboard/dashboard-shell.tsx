"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type ReactNode,
} from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  BookOpen,
  CheckCircle,
  ChartNoAxesColumnIncreasing,
  ChevronLeft,
  CircleAlert,
  ClipboardList,
  LayoutDashboard,
  Menu,
  MessageSquareWarning,
  Settings,
  Trophy,
  UserRound,
  X,
  type LucideIcon,
} from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import NotificationCenter from "@/components/dashboard/notification-center";
import ProfileMenu from "@/components/dashboard/profile-menu";
import ActiveAttemptPrompt, {
  type ActiveAttemptInfo,
} from "@/components/dashboard/active-attempt-prompt";
import ServerClock from "@/components/dashboard/server-clock";
import LanguageMenu from "@/components/dashboard/language-menu";
import type { DashboardNotification } from "@/lib/notifications";
import type { Locale } from "@/lib/i18n";
import PhiMark from "@/components/ui/phi-mark";

const SIDEBAR_WIDTH = 252;
const SIDEBAR_COLLAPSED_WIDTH = 72;
const NAV_ITEM_HEIGHT = 40;
const NAV_ITEM_PITCH = 44;
const COLLAPSE_STORAGE_KEY = "uniphi_sidebar_collapsed";

export type ShellLabels = {
  overview: string;
  classes: string;
  quizzes: string;
  results: string;
  notifications: string;
  invitations: string;
  complaints: string;
  settings: string;
  leaderboard: string;
  workspace: string;
  instructorWorkspace: string;
  studentWorkspace: string;
  language: string;
  profile: string;
  theme: string;
  signOut: string;
};

type DashboardRole = "student" | "instructor";

type DashboardShellProps = {
  children: ReactNode;
  role: DashboardRole;
  notifications: DashboardNotification[];
  userName: string;
  avatarUrl: string | null;
  serverTime: string;
  profileComplete?: boolean;
  locale?: Locale;
  labels?: Partial<ShellLabels>;
  xp?: number;
  activeAttempt?: ActiveAttemptInfo | null;
  complaintUnread?: number;
  pendingInvites?: number;
};

type NavigationItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  badge?: number;
};

function matchesNavigationPath(pathname: string, href: string) {
  if (
    href === "/instructor/quizzes" &&
    /^\/instructor\/quizzes\/[^/]+\/(results|review)(\/|$)/.test(pathname)
  ) {
    return false;
  }
  if (
    href === "/instructor/results" &&
    (pathname.startsWith("/instructor/results") ||
      /^\/instructor\/quizzes\/[^/]+\/(results|review)(\/|$)/.test(pathname))
  ) {
    return true;
  }
  return (
    pathname === href ||
    (href !== "/student" &&
      href !== "/instructor" &&
      pathname.startsWith(`${href}/`))
  );
}

const defaultLabels: ShellLabels = {
  overview: "Overview",
  classes: "Classes",
  quizzes: "Quizzes",
  results: "Results",
  notifications: "Notifications",
  invitations: "Invitations",
  complaints: "Complaints",
  settings: "Settings",
  leaderboard: "Leaderboard",
  workspace: "Workspace",
  instructorWorkspace: "Instructor workspace",
  studentWorkspace: "Student workspace",
  language: "Language",
  profile: "Profile",
  theme: "Dark mode",
  signOut: "Sign out",
};

function getNavigation(
  role: DashboardRole,
  labels: ShellLabels,
  pendingInvites = 0
): NavigationItem[] {
  if (role === "student") {
    return [
      { href: "/student", label: labels.overview, icon: LayoutDashboard },
      { href: "/student/classes", label: labels.classes, icon: BookOpen },
      { href: "/student/quizzes", label: labels.quizzes, icon: ClipboardList },
      { href: "/student/results", label: labels.results, icon: CheckCircle },
      {
        href: "/student/complaints",
        label: labels.complaints,
        icon: MessageSquareWarning,
      },
      { href: "/student/leaderboard", label: labels.leaderboard, icon: Trophy },
      {
        href: "/student/notifications",
        label: labels.notifications,
        icon: Bell,
      },
      { href: "/student/settings", label: labels.settings, icon: Settings },
    ];
  }

  return [
    { href: "/instructor", label: labels.overview, icon: LayoutDashboard },
    {
      href: "/instructor/classes",
      label: labels.classes,
      icon: BookOpen,
      badge: pendingInvites,
    },
    { href: "/instructor/quizzes", label: labels.quizzes, icon: ClipboardList },
    {
      href: "/instructor/results",
      label: labels.results,
      icon: ChartNoAxesColumnIncreasing,
    },
    {
      href: "/instructor/complaints",
      label: labels.complaints,
      icon: MessageSquareWarning,
    },
    {
      href: "/instructor/notifications",
      label: labels.notifications,
      icon: Bell,
    },
    { href: "/instructor/settings", label: labels.settings, icon: Settings },
  ];
}

function SidebarNavigation({
  items,
  pathname,
  expanded,
  onNavigate,
}: {
  items: NavigationItem[];
  pathname: string;
  expanded: boolean;
  onNavigate?: () => void;
}) {
  const activeIndex = items.findIndex((item) =>
    matchesNavigationPath(pathname, item.href)
  );

  return (
    <nav
      aria-label="Main navigation"
      className="relative mt-3 space-y-1"
    >
      <span
        aria-hidden="true"
        className="sidebar-indicator pointer-events-none absolute inset-x-0 top-0 rounded-md bg-sidebar-primary"
        style={{
          height: NAV_ITEM_HEIGHT,
          transform: `translateY(${Math.max(0, activeIndex) * NAV_ITEM_PITCH}px)`,
          opacity: activeIndex >= 0 ? 1 : 0,
        }}
      />
      {items.map((item) => {
        const Icon = item.icon;
        const active = matchesNavigationPath(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "group relative z-10 flex h-10 items-center gap-3 rounded-md px-2.5 text-sm font-medium transition-colors duration-150",
              active
                ? "text-sidebar-primary-foreground"
                : "text-sidebar-foreground/72 hover:bg-white/[0.06] hover:text-sidebar-foreground"
            )}
          >
            <Icon
              className="size-5 shrink-0"
              strokeWidth={active ? 2 : 1.8}
              aria-hidden="true"
            />
            <span
              className={cn(
                "flex min-w-0 flex-1 items-center justify-between gap-2 whitespace-nowrap transition-[opacity,transform] duration-150 ease-out",
                expanded
                  ? "translate-x-0 opacity-100"
                  : "pointer-events-none -translate-x-2 opacity-0 rtl:translate-x-2"
              )}
            >
              <span className="truncate">{item.label}</span>
              {item.badge && item.badge > 0 ? (
                <span
                  className="grid min-w-5 shrink-0 place-items-center rounded-sm bg-destructive px-1.5 py-0.5 text-[0.65rem] font-semibold tabular-nums text-white"
                  aria-label={`${item.badge} pending`}
                >
                  {item.badge > 99 ? "99+" : item.badge}
                </span>
              ) : null}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

function ProfileCard({
  href,
  userName,
  role,
  avatarUrl,
  expanded,
  onNavigate,
}: {
  href: string;
  userName: string;
  role: DashboardRole;
  avatarUrl: string | null;
  expanded: boolean;
  onNavigate?: () => void;
}) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      className="flex items-center gap-3 rounded-md border border-white/10 bg-white/[0.03] p-2 transition-colors hover:border-white/20 hover:bg-white/[0.07]"
    >
      {avatarUrl ? (
        <Image
          src={avatarUrl}
          alt=""
          width={34}
          height={34}
          unoptimized
          className="size-8.5 shrink-0 rounded-full object-cover"
        />
      ) : (
        <span className="grid size-8.5 shrink-0 place-items-center rounded-full bg-white/15 text-white">
          <UserRound className="size-4" aria-hidden="true" />
        </span>
      )}
      <div
        className={cn(
          "min-w-0 whitespace-nowrap transition-[opacity,transform] duration-200 ease-out",
          expanded
            ? "translate-x-0 opacity-100"
            : "pointer-events-none -translate-x-2 opacity-0 rtl:translate-x-2"
        )}
      >
        <p className="max-w-[9.5rem] truncate text-sm font-medium text-white">
          {userName}
        </p>
        <p className="text-xs text-white/65">
          {role === "instructor" ? "Instructor" : "Student"}
        </p>
      </div>
    </Link>
  );
}

export default function DashboardShell({
  children,
  role,
  notifications,
  userName,
  avatarUrl,
  serverTime,
  profileComplete = true,
  locale = "en",
  labels: labelOverrides,
  activeAttempt = null,
  complaintUnread = 0,
  pendingInvites = 0,
}: DashboardShellProps) {
  const labels = { ...defaultLabels, ...labelOverrides };
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const ignoreHoverRef = useRef(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const mobileNavigationDialogRef = useRef<HTMLDialogElement>(null);
  const basePath = role === "instructor" ? "/instructor" : "/student";
  const profileHref = `${basePath}/profile`;
  const previewItems = getNavigation(role, labels, pendingInvites).map(
    (item) =>
      item.href === `${basePath}/complaints`
        ? { ...item, badge: complaintUnread }
        : item
  );
  const items = profileComplete
    ? previewItems
    : [{ href: profileHref, label: "Complete profile", icon: UserRound }];
  const activeItem =
    pathname === "/student/profile" || pathname === "/instructor/profile"
      ? { href: pathname, label: labels.profile, icon: UserRound }
      : pathname === `${basePath}/settings`
        ? { href: pathname, label: labels.settings, icon: Settings }
        : items.find((item) => matchesNavigationPath(pathname, item.href)) ??
          items[0];
  const workspaceName =
    role === "instructor" ? labels.instructorWorkspace : labels.studentWorkspace;
  const expanded = !collapsed || hovered || focused;

  useEffect(() => {
    try {
      setCollapsed(
        window.localStorage.getItem(COLLAPSE_STORAGE_KEY) === "1"
      );
    } catch {
      // Storage can be unavailable in private browsing; keep the default open.
    }
  }, []);

  const setCollapsedPreference = useCallback((next: boolean) => {
    setCollapsed(next);
    try {
      window.localStorage.setItem(COLLAPSE_STORAGE_KEY, next ? "1" : "0");
    } catch {
      // Ignore storage failures.
    }
  }, []);

  const handleSidebarBlur = useCallback((event: FocusEvent<HTMLElement>) => {
    const next = event.relatedTarget as Node | null;
    if (!next || !event.currentTarget.contains(next)) {
      setFocused(false);
    }
  }, []);

  useEffect(() => {
    const dialog = mobileNavigationDialogRef.current;
    if (!dialog) return;

    if (mobileMenuOpen && !dialog.open) {
      dialog.showModal();
    } else if (!mobileMenuOpen && dialog.open) {
      dialog.close();
    }
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (mobileNavigationDialogRef.current?.open) {
      mobileNavigationDialogRef.current.close();
    }
  }, [pathname]);

  useEffect(() => {
    const desktopViewport = window.matchMedia("(min-width: 768px)");
    const closeOnDesktop = () => {
      if (desktopViewport.matches) {
        setMobileMenuOpen(false);
      }
    };
    desktopViewport.addEventListener("change", closeOnDesktop);
    return () => {
      desktopViewport.removeEventListener("change", closeOnDesktop);
    };
  }, []);

  const hoverExpanded = collapsed && hovered;

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <ActiveAttemptPrompt
        attempt={activeAttempt}
        initialNow={serverTime}
      />
      <aside
        aria-label={`${role} sidebar`}
        onMouseEnter={() => {
          if (ignoreHoverRef.current) return;
          setHovered(true);
        }}
        onMouseLeave={() => {
          ignoreHoverRef.current = false;
          setHovered(false);
        }}
        onFocusCapture={(event) => {
          if (event.target === toggleRef.current) return;
          setFocused(true);
        }}
        onBlurCapture={handleSidebarBlur}
        className={cn(
          "fixed inset-y-0 start-0 z-40 hidden h-dvh flex-col border-e border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width,box-shadow] duration-250 ease-[cubic-bezier(0.22,0.85,0.24,1)] md:flex",
          hoverExpanded && "shadow-[0_24px_48px_-20px_rgba(0,0,0,0.55)]"
        )}
        style={{
          width: expanded ? SIDEBAR_WIDTH : SIDEBAR_COLLAPSED_WIDTH,
        }}
      >
        <div className="absolute inset-0 flex flex-col overflow-hidden">
          <Link
            href={role === "instructor" ? "/instructor" : "/student"}
            className="flex h-16 shrink-0 items-center gap-3 border-b border-sidebar-border px-[16px] text-sidebar-foreground transition-colors hover:bg-white/[0.04]"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-md bg-white text-primary">
              <PhiMark className="size-5" />
            </span>
            <span
              className={cn(
                "whitespace-nowrap text-lg font-semibold tracking-tight text-white transition-opacity duration-150",
                expanded ? "opacity-100" : "opacity-0"
              )}
            >
              uniphi
            </span>
          </Link>

          <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-[16px] pb-4 pt-5">
            <p
              className={cn(
                "px-2.5 text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-white/45 transition-opacity duration-150",
                expanded ? "opacity-100" : "opacity-0"
              )}
            >
              {labels.workspace}
            </p>
            <SidebarNavigation
              items={items}
              pathname={pathname}
              expanded={expanded}
            />
          </div>

          <div className="shrink-0 border-t border-sidebar-border p-3">
            <ProfileCard
              href={profileHref}
              userName={userName}
              role={role}
              avatarUrl={avatarUrl}
              expanded={expanded}
            />
          </div>
        </div>

        <button
          ref={toggleRef}
          type="button"
          aria-label={collapsed ? "Pin sidebar open" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          title={collapsed ? "Pin sidebar open" : "Collapse sidebar"}
          className="absolute end-[-16px] top-[16px] z-20 grid size-8 cursor-pointer place-items-center rounded-md border border-sidebar-border bg-sidebar text-sidebar-foreground shadow-[0_2px_8px_rgba(0,0,0,0.3)] transition-colors hover:border-sidebar-ring/60 hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sidebar-ring"
          onClick={() => {
            if (collapsed) {
              setCollapsedPreference(false);
              setHovered(false);
              setFocused(false);
              ignoreHoverRef.current = false;
            } else {
              ignoreHoverRef.current = true;
              setCollapsedPreference(true);
              setHovered(false);
              setFocused(false);
            }
          }}
        >
          <ChevronLeft
            className={cn(
              "size-[18px] transition-transform duration-250",
              collapsed ? "rotate-180 rtl:rotate-0" : "rtl:rotate-180"
            )}
            strokeWidth={2}
            aria-hidden="true"
          />
        </button>
      </aside>

      <div
        className="shell-main min-h-dvh"
        style={{
          ["--shell-sidebar" as string]: `${
            collapsed ? SIDEBAR_COLLAPSED_WIDTH : SIDEBAR_WIDTH
          }px`,
        }}
      >
        <header className="sticky top-0 z-20 border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/85">
          <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-md border border-border bg-card text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:hidden"
                aria-label={mobileMenuOpen ? "Close navigation" : "Open navigation"}
                aria-expanded={mobileMenuOpen}
                aria-controls="mobile-dashboard-navigation"
                onClick={() => setMobileMenuOpen((open) => !open)}
              >
                {mobileMenuOpen ? (
                  <X className="size-5" aria-hidden="true" />
                ) : (
                  <Menu className="size-5" aria-hidden="true" />
                )}
              </button>
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-muted-foreground">
                  {workspaceName}
                </p>
                <p className="truncate text-sm font-semibold">
                  {activeItem?.label}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
              <div className="hidden lg:block">
                <ServerClock initialTime={serverTime} />
              </div>
              <LanguageMenu locale={locale} label={labels.language} />
              <NotificationCenter
                initialNotifications={notifications}
                notificationsHref={
                  role === "instructor"
                    ? "/instructor/notifications"
                    : "/student/notifications"
                }
              />
              <ProfileMenu
                role={role}
                userName={userName}
                avatarUrl={avatarUrl}
                locale={locale}
                labels={{
                  profile: labels.profile,
                  language: labels.language,
                  theme: labels.theme,
                  signOut: labels.signOut,
                }}
              />
            </div>
          </div>
        </header>

        <dialog
          ref={mobileNavigationDialogRef}
          id="mobile-dashboard-navigation"
          aria-label={`${role} navigation`}
          className="mobile-navigation-dialog fixed inset-y-0 start-0 m-0 h-dvh max-h-dvh w-[min(20rem,calc(100vw-2.5rem))] max-w-none border-0 bg-transparent p-0 text-sidebar-foreground shadow-none md:hidden"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setMobileMenuOpen(false);
            }
          }}
          onClose={() => setMobileMenuOpen(false)}
        >
          <div className="flex h-full flex-col overflow-y-auto border-e border-sidebar-border bg-sidebar shadow-xl">
            <div className="flex h-16 shrink-0 items-center justify-between border-b border-sidebar-border px-4">
              <Link
                href={role === "instructor" ? "/instructor" : "/student"}
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-10 items-center gap-3 rounded-md pe-2 text-sidebar-foreground"
              >
                <span className="grid size-9 place-items-center rounded-md bg-white text-primary">
                  <PhiMark className="size-5" />
                </span>
                <span className="text-lg font-semibold tracking-tight text-white">
                  uniphi
                </span>
              </Link>
              <button
                type="button"
                className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-md text-white/75 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sidebar-ring"
                aria-label="Close navigation"
                onClick={() => setMobileMenuOpen(false)}
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-6">
              <p className="px-3 text-xs font-semibold tracking-[0.12em] text-white/55">
                {labels.workspace}
              </p>
              <div className="px-1">
                <SidebarNavigation
                  items={items}
                  pathname={pathname}
                  expanded
                  onNavigate={() => setMobileMenuOpen(false)}
                />
              </div>
            </div>
            <div className="shrink-0 border-t border-sidebar-border p-4">
              <ProfileCard
                href={profileHref}
                userName={userName}
                role={role}
                avatarUrl={avatarUrl}
                expanded
                onNavigate={() => setMobileMenuOpen(false)}
              />
            </div>
          </div>
        </dialog>

        <main className="mx-auto w-full max-w-[1440px] px-4 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-7">
          {!profileComplete && pathname !== profileHref ? (
            <div
              role="status"
              className="animate-update mb-5 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-muted/70 p-4"
            >
              <div className="flex items-start gap-3">
                <CircleAlert
                  className="mt-0.5 size-5 shrink-0"
                  aria-hidden="true"
                />
                <div>
                  <p className="font-semibold">
                    Finish your {role} profile to continue
                  </p>
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">
                    Complete this one-time setup before using Uniphi. Profile
                    pictures are optional.
                  </p>
                </div>
              </div>
              <Link
                href={profileHref}
                className={buttonVariants({
                  variant: "outline",
                  className: "h-10",
                })}
              >
                Complete profile
              </Link>
            </div>
          ) : null}
          {children}
        </main>
      </div>
    </div>
  );
}
