"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Languages } from "@/components/ui/icons";
import { setLocaleAction } from "@/lib/actions/locale";
import type { Locale } from "@/lib/i18n";

const OPTIONS: Array<{ code: Locale; native: string }> = [
  { code: "en", native: "English" },
  { code: "ar", native: "العربية" },
];

export default function LanguageSwitcher({
  locale,
  label,
}: {
  locale: Locale;
  label: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [optimistic, setOptimistic] = useState<Locale>(locale);

  const change = (next: Locale) => {
    if (next === optimistic || pending) return;
    setOptimistic(next);
    document.documentElement.setAttribute("lang", next);
    document.documentElement.setAttribute(
      "dir",
      next === "ar" ? "rtl" : "ltr"
    );
    startTransition(async () => {
      await setLocaleAction(next);
      router.refresh();
    });
  };

  return (
    <div className="space-y-2">
      <p className="flex items-center gap-2 px-1 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
        <Languages className="size-3.5" aria-hidden="true" />
        {label}
      </p>
      <div
        role="group"
        aria-label={label}
        className="relative grid grid-cols-2 gap-1 rounded-xl border border-border bg-muted/60 p-1"
      >
        <span
          aria-hidden="true"
          className="absolute inset-y-1 w-[calc(50%-0.375rem)] rounded-lg bg-card shadow-sm ring-1 ring-border transition-all duration-300 ease-out"
          style={{
            insetInlineStart:
              optimistic === "ar" ? "calc(50% + 0.125rem)" : "0.25rem",
          }}
        />
        {OPTIONS.map((option) => {
          const active = optimistic === option.code;
          return (
            <button
              key={option.code}
              type="button"
              onClick={() => change(option.code)}
              aria-pressed={active}
              className={`relative z-10 flex min-h-9 cursor-pointer items-center justify-center rounded-lg px-4 text-sm font-semibold transition-colors duration-300 ${
                active
                  ? "text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {option.native}
            </button>
          );
        })}
      </div>
    </div>
  );
}
