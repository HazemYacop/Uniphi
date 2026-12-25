"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "@/components/ui/icons";
import { setLocaleAction } from "@/lib/actions/locale";
import type { Locale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const OPTIONS: Array<{ code: Locale; native: string; short: string }> = [
  { code: "en", native: "English", short: "EN" },
  { code: "ar", native: "العربية", short: "ع" },
];

/** Compact language switch: shows the active language only, opens a menu. */
export default function LanguageMenu({
  locale,
  label,
}: {
  locale: Locale;
  label: string;
}) {
  const router = useRouter();
  const [phase, setPhase] = useState<"closed" | "open" | "closing">("closed");
  const [optimistic, setOptimistic] = useState<Locale>(locale);
  const [pending, setPending] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<number | null>(null);
  const open = phase === "open";
  const mounted = phase !== "closed";
  const active =
    OPTIONS.find((option) => option.code === optimistic) ?? OPTIONS[0];

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const closeMenu = useCallback(() => {
    if (phase !== "open") return;
    clearCloseTimer();
    setPhase("closing");
    closeTimerRef.current = window.setTimeout(() => {
      setPhase("closed");
      closeTimerRef.current = null;
    }, 160);
  }, [clearCloseTimer, phase]);

  useEffect(() => {
    if (!open) return;

    function closeOutside(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) closeMenu();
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

  useEffect(() => clearCloseTimer, [clearCloseTimer]);

  const change = async (next: Locale) => {
    closeMenu();
    if (next === optimistic || pending) return;
    setOptimistic(next);
    setPending(true);
    document.documentElement.setAttribute("lang", next);
    document.documentElement.setAttribute(
      "dir",
      next === "ar" ? "rtl" : "ltr"
    );
    await setLocaleAction(next);
    router.refresh();
    setPending(false);
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={`${label}: ${active.native}`}
        title={label}
        aria-expanded={open}
        aria-controls="language-menu"
        onClick={() => {
          if (open) {
            closeMenu();
            return;
          }
          clearCloseTimer();
          setPhase("open");
        }}
        className={cn(
          "grid h-10 min-w-10 cursor-pointer place-items-center rounded-full px-2 text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          (open || pending) && "text-foreground"
        )}
      >
        {active.short}
      </button>

      {mounted ? (
        <div
          id="language-menu"
          className={`${
            phase === "closing" ? "profile-menu-exit" : "profile-menu-enter"
          } absolute end-0 top-full z-50 w-44 pt-2`}
        >
          <div
            role="menu"
            aria-label={label}
            className="overflow-hidden rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-xl"
          >
            {OPTIONS.map((option) => {
              const selected = optimistic === option.code;
              return (
                <button
                  key={option.code}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  onClick={() => void change(option.code)}
                  className={cn(
                    "flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm transition-colors",
                    selected
                      ? "bg-muted font-semibold text-foreground"
                      : "text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                  )}
                >
                  <span>{option.native}</span>
                  {selected ? (
                    <Check className="size-4 text-primary" aria-hidden="true" />
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
