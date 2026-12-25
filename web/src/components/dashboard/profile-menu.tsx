"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import SignOutButton from "@/components/dashboard/sign-out-button";
import { readTheme, toggleTheme } from "@/lib/theme";
import {
  CloseIcon,
  ContrastIcon,
  SunIcon,
  UserIcon,
} from "@/components/ui/icons";
import type { Locale } from "@/lib/i18n";

type ProfileMenuProps = {
  role: "student" | "instructor";
  userName: string;
  avatarUrl: string | null;
  userEmail?: string | null;
  locale?: Locale;
  labels?: {
    profile: string;
    language: string;
    theme: string;
    signOut: string;
  };
};

export default function ProfileMenu({
  role,
  userName,
  avatarUrl,
  userEmail,
  labels,
}: ProfileMenuProps) {
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const menuRef = useRef<HTMLDivElement>(null);
  const profileHref =
    role === "student" ? "/student/profile" : "/instructor/profile";
  const text = {
    profile: labels?.profile ?? "Profile",
    theme: labels?.theme ?? "Dark mode",
    signOut: labels?.signOut ?? "Sign out",
  };

  useEffect(() => {
    setTheme(readTheme());
  }, []);

  const closeMenu = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open) return;

    function closeOutside(event: PointerEvent) {
      if (!menuRef.current?.contains(event.target as Node)) closeMenu();
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") closeMenu();
    }

    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [closeMenu, open]);

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        aria-label="Profile menu"
        aria-expanded={open}
        aria-controls="profile-menu"
        className="flex h-10 cursor-pointer items-center gap-1 rounded-full p-0.5 transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        onClick={() => setOpen((current) => !current)}
      >
        {avatarUrl ? (
          <Image
            src={avatarUrl}
            alt=""
            width={36}
            height={36}
            unoptimized
            className="size-9 rounded-full object-cover ring-1 ring-border"
          />
        ) : (
          <span className="grid size-9 place-items-center rounded-full bg-secondary text-sm font-semibold text-foreground ring-1 ring-border">
            {userName.slice(0, 1).toUpperCase()}
          </span>
        )}
      </button>
      {open ? (
        <div
          id="profile-menu"
          className="profile-menu-enter absolute end-0 top-full z-50 w-64 pt-2"
        >
          <div className="overflow-hidden rounded-lg border border-border bg-popover p-1.5 text-popover-foreground shadow-[var(--shadow-lift)]">
            <div className="flex items-start gap-2.5 px-2.5 py-2">
              {avatarUrl ? (
                <Image
                  src={avatarUrl}
                  alt=""
                  width={32}
                  height={32}
                  unoptimized
                  className="size-8 shrink-0 rounded-full object-cover"
                />
              ) : (
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-secondary text-xs font-semibold text-foreground">
                  {userName.slice(0, 1).toUpperCase()}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{userName}</p>
                <p className="truncate text-xs capitalize text-muted-foreground">
                  {userEmail || role}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close profile menu"
                className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                onClick={closeMenu}
              >
                <CloseIcon className="size-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={(event) => {
                setTheme(toggleTheme({ x: event.clientX, y: event.clientY }));
              }}
              aria-pressed={theme === "dark"}
              className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-[0.65rem] px-2.5 py-2.5 text-sm font-medium transition-colors hover:bg-muted"
            >
              <span className="flex items-center gap-2.5">
                {theme === "dark" ? (
                  <SunIcon className="size-[18px]" />
                ) : (
                  <ContrastIcon className="size-[18px]" />
                )}
                {text.theme}
              </span>
              <span
                aria-hidden="true"
                className={`relative h-5 w-9 shrink-0 rounded-full transition-colors duration-200 ${
                  theme === "dark" ? "bg-primary" : "bg-input"
                }`}
              >
                <span
                  className={`absolute top-0.5 size-4 rounded-full bg-card shadow-sm transition-all duration-200 ${
                    theme === "dark" ? "start-[1.15rem]" : "start-0.5"
                  }`}
                />
              </span>
            </button>

            <div className="my-1 h-px bg-border" aria-hidden="true" />

            <Link
              href={profileHref}
              onClick={closeMenu}
              className="flex w-full items-center gap-2.5 rounded-[0.65rem] px-2.5 py-2.5 text-sm font-medium transition-colors hover:bg-muted"
            >
              <UserIcon className="size-[18px]" />
              {text.profile}
            </Link>
            <SignOutButton label={text.signOut} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
