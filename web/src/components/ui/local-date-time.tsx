"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

type DateTimeMode = "date" | "datetime" | "time" | "relative";

function formatValue(
  value: string | number | Date,
  mode: DateTimeMode,
  locale?: string
): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const lang = locale ?? document.documentElement.lang ?? "en";
  const tag = lang === "ar" ? "ar-EG" : "en";

  if (mode === "relative") {
    const diffMs = date.getTime() - Date.now();
    const abs = Math.abs(diffMs);
    const rtf = new Intl.RelativeTimeFormat(tag, { numeric: "auto" });
    const minutes = Math.round(diffMs / 60000);
    if (abs < 60_000) return rtf.format(Math.round(diffMs / 1000), "second");
    if (abs < 3_600_000) return rtf.format(minutes, "minute");
    if (abs < 86_400_000) return rtf.format(Math.round(diffMs / 3_600_000), "hour");
    if (abs < 604_800_000) return rtf.format(Math.round(diffMs / 86_400_000), "day");
    return new Intl.DateTimeFormat(tag, { dateStyle: "medium" }).format(date);
  }

  const options: Intl.DateTimeFormatOptions =
    mode === "date"
      ? { dateStyle: "medium" }
      : mode === "time"
        ? { timeStyle: "short" }
        : { dateStyle: "medium", timeStyle: "short" };

  // No timeZone option: the browser uses the visitor's own timezone.
  return new Intl.DateTimeFormat(tag, options).format(date);
}

/**
 * Renders a date/time in the visitor's local timezone. The server renders a
 * neutral placeholder and the browser fills in the converted value.
 */
export default function LocalDateTime({
  value,
  mode = "datetime",
  locale,
  className,
  fallback = "—",
}: {
  value: string | number | Date | null | undefined;
  mode?: DateTimeMode;
  locale?: string;
  className?: string;
  fallback?: string;
}) {
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
    if (value === null || value === undefined) {
      setText(fallback);
      return;
    }
    setText(formatValue(value, mode, locale));
  }, [fallback, locale, mode, value]);

  if (value === null || value === undefined) {
    return <span className={className}>{fallback}</span>;
  }

  return (
    <time
      dateTime={new Date(value).toISOString()}
      className={cn(className)}
      suppressHydrationWarning
    >
      {text ?? "\u00a0"}
    </time>
  );
}
