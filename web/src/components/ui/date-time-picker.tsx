"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "@/components/ui/icons";
import Select from "@/components/ui/select";
import type { Locale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type DateTimePickerProps = {
  id?: string;
  name: string;
  utcName?: string;
  value: string;
  onChange: (value: string) => void;
  locale?: Locale;
  className?: string;
  disabled?: boolean;
};

const HOUR_OPTIONS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((hour) => ({
  value: String(hour),
  label: String(hour).padStart(2, "0"),
}));
const MINUTES = Array.from({ length: 60 }, (_, minute) => ({
  value: String(minute),
  label: String(minute).padStart(2, "0"),
}));

const LABELS: Record<
  Locale,
  {
    placeholder: string;
    hour: string;
    minute: string;
    now: string;
    done: string;
    am: string;
    pm: string;
    previousMonth: string;
    nextMonth: string;
    pickerLabel: string;
    weekdays: string[];
  }
> = {
  en: {
    placeholder: "Pick a date and time",
    hour: "Hour",
    minute: "Minute",
    now: "Now",
    done: "Done",
    am: "AM",
    pm: "PM",
    previousMonth: "Previous month",
    nextMonth: "Next month",
    pickerLabel: "Choose date and time",
    weekdays: ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"],
  },
  ar: {
    placeholder: "اختر التاريخ والوقت",
    hour: "الساعة",
    minute: "الدقيقة",
    now: "الآن",
    done: "تم",
    am: "ص",
    pm: "م",
    previousMonth: "الشهر السابق",
    nextMonth: "الشهر التالي",
    pickerLabel: "اختر التاريخ والوقت",
    weekdays: ["أحد", "اثن", "ثلا", "أرب", "خمي", "جمع", "سبت"],
  },
};

type DateParts = {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number; // 0-23
  minute: number;
};

function pad(value: number) {
  return String(value).padStart(2, "0");
}

function toLocalValue(parts: DateParts) {
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`;
}

function parseLocalValue(value: string): DateParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!match) return null;
  const parts: DateParts = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    hour: Number(match[4]),
    minute: Number(match[5]),
  };
  if (
    parts.month < 1 ||
    parts.month > 12 ||
    parts.day < 1 ||
    parts.day > 31 ||
    parts.hour > 23 ||
    parts.minute > 59
  ) {
    return null;
  }
  return parts;
}

function to12Hour(hour24: number) {
  const hour = hour24 % 12;
  return hour === 0 ? 12 : hour;
}

function from12Hour(hour12: number, period: "AM" | "PM") {
  if (period === "AM") return hour12 === 12 ? 0 : hour12;
  return hour12 === 12 ? 12 : hour12 + 12;
}

function formatParts(parts: DateParts, locale: Locale) {
  const date = new Date(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute
  );
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hourCycle: "h12",
  }).format(date);
}

function partsToUtc(parts: DateParts) {
  return new Date(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute
  ).toISOString();
}

export default function DateTimePicker({
  id,
  name,
  utcName = "startAtUtc",
  value,
  onChange,
  locale = "en",
  className,
  disabled = false,
}: DateTimePickerProps) {
  const labels = LABELS[locale];
  const parsed = parseLocalValue(value);
  const [open, setOpen] = useState(false);
  const [utcValue, setUtcValue] = useState("");
  const [popoverStyle, setPopoverStyle] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);
  const now = useMemo(() => new Date(), []);
  const [viewYear, setViewYear] = useState(
    parsed?.year ?? now.getFullYear()
  );
  const [viewMonth, setViewMonth] = useState(
    parsed?.month ?? now.getMonth() + 1
  );
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const currentParts: DateParts =
    parsed ?? {
      year: viewYear,
      month: viewMonth,
      day: 1,
      hour: 9,
      minute: 0,
    };

  const currentHour12 = to12Hour(currentParts.hour);
  const currentPeriod: "AM" | "PM" =
    currentParts.hour >= 12 ? "PM" : "AM";

  useEffect(() => {
    if (!parsed) {
      setUtcValue("");
      return;
    }
    setUtcValue(partsToUtc(parsed));
    setViewYear(parsed.year);
    setViewMonth(parsed.month);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const updatePosition = useCallback(() => {
    const button = buttonRef.current;
    if (!button) return;
    const rect = button.getBoundingClientRect();
    const width = Math.min(332, window.innerWidth - 16);
    const estimatedHeight = 420;
    const direction = window.getComputedStyle(button).direction;
    let left =
      direction === "rtl" ? rect.right - width : rect.left;
    left = Math.min(
      Math.max(8, left),
      Math.max(8, window.innerWidth - width - 8)
    );
    const below = rect.bottom + 8;
    const top =
      below + estimatedHeight > window.innerHeight
        ? Math.max(8, rect.top - estimatedHeight - 8)
        : below;
    setPopoverStyle({ top, left, width });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    function handlePointerDown(event: PointerEvent) {
      const target = event.target as Node;
      // Do not close the picker when the user interacts with a dropdown
      // (keyboard select) that is portalled to the dialog or body.
      if (
        target instanceof Element &&
        target.closest("[data-select-menu], [role='listbox']")
      ) {
        return;
      }
      if (
        !rootRef.current?.contains(target) &&
        !popoverRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, updatePosition]);

  function setDateParts(next: Partial<DateParts>) {
    onChange(toLocalValue({ ...currentParts, ...next }));
  }

  function changeMonth(delta: number) {
    let month = viewMonth + delta;
    let year = viewYear;
    if (month < 1) {
      month = 12;
      year -= 1;
    } else if (month > 12) {
      month = 1;
      year += 1;
    }
    setViewMonth(month);
    setViewYear(year);
  }

  const monthLabel = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en", {
    month: "long",
    year: "numeric",
  }).format(new Date(viewYear, viewMonth - 1, 1));

  const calendarDays = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth - 1, 1);
    const startWeekday = firstDay.getDay();
    const start = new Date(viewYear, viewMonth - 1, 1 - startWeekday);
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(
        start.getFullYear(),
        start.getMonth(),
        start.getDate() + index
      );
      return {
        year: date.getFullYear(),
        month: date.getMonth() + 1,
        day: date.getDate(),
        inMonth: date.getMonth() + 1 === viewMonth,
      };
    });
  }, [viewMonth, viewYear]);

  const today = new Date();
  const todayKey = `${today.getFullYear()}-${today.getMonth() + 1}-${today.getDate()}`;
  const selectedKey = parsed
    ? `${parsed.year}-${parsed.month}-${parsed.day}`
    : "";

  const periodOptions = [
    { value: "AM", label: labels.am },
    { value: "PM", label: labels.pm },
  ];

  return (
    <div ref={rootRef} className={cn("relative w-full", className)}>
      <input type="hidden" name={name} value={value} />
      <input type="hidden" name={utcName} value={utcValue} />
      <button
        ref={buttonRef}
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          if (open) {
            setOpen(false);
            return;
          }
          updatePosition();
          setOpen(true);
        }}
        className={cn(
          "flex h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl border border-input bg-card px-3.5 text-start text-sm text-foreground shadow-sm outline-none transition-all",
          "hover:border-primary/45 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/25",
          open && "border-ring ring-3 ring-ring/25",
          disabled && "cursor-not-allowed opacity-60"
        )}
      >
        <CalendarDays className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span
          className={cn(
            "min-w-0 flex-1 truncate font-medium tabular-nums",
            !parsed && "font-normal text-muted-foreground"
          )}
        >
          {parsed ? formatParts(parsed, locale) : labels.placeholder}
        </span>
        <ChevronDown
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform duration-200",
            open && "rotate-180 text-foreground"
          )}
          aria-hidden="true"
        />
      </button>

      {open && popoverStyle && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={popoverRef}
              role="dialog"
              aria-label={labels.pickerLabel}
              style={{
                position: "fixed",
                top: popoverStyle.top,
                left: popoverStyle.left,
                width: popoverStyle.width,
              }}
              className="profile-menu-enter z-[120] rounded-2xl border border-border bg-popover p-4 text-popover-foreground shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  aria-label={labels.previousMonth}
                  onClick={() => changeMonth(-1)}
                  className="grid size-9 cursor-pointer place-items-center rounded-xl border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <ChevronLeft className="size-4 rtl:rotate-180" aria-hidden="true" />
                </button>
                <p className="text-sm font-semibold">{monthLabel}</p>
                <button
                  type="button"
                  aria-label={labels.nextMonth}
                  onClick={() => changeMonth(1)}
                  className="grid size-9 cursor-pointer place-items-center rounded-xl border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <ChevronRight className="size-4 rtl:rotate-180" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-3 grid grid-cols-7 gap-1 text-center">
                {labels.weekdays.map((weekday) => (
                  <span
                    key={weekday}
                    className="py-1 text-[0.65rem] font-semibold uppercase tracking-wide text-muted-foreground"
                  >
                    {weekday}
                  </span>
                ))}
                {calendarDays.map((cell) => {
                  const key = `${cell.year}-${cell.month}-${cell.day}`;
                  const isSelected = key === selectedKey;
                  const isToday = key === todayKey;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        setDateParts({
                          year: cell.year,
                          month: cell.month,
                          day: cell.day,
                        });
                        setViewYear(cell.year);
                        setViewMonth(cell.month);
                      }}
                      className={cn(
                        "grid h-9 w-full cursor-pointer place-items-center rounded-lg text-sm tabular-nums transition-colors",
                        cell.inMonth
                          ? "text-foreground hover:bg-muted"
                          : "text-muted-foreground/45 hover:bg-muted/60",
                        isToday && !isSelected && "ring-1 ring-primary/40",
                        isSelected &&
                          "bg-primary font-semibold text-primary-foreground shadow-sm hover:bg-primary"
                      )}
                    >
                      {cell.day}
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 grid grid-cols-[1fr_1fr_5rem] gap-2 border-t border-border pt-4">
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-muted-foreground">
                    {labels.hour}
                  </span>
                  <Select
                    ariaLabel={labels.hour}
                    options={HOUR_OPTIONS}
                    value={String(currentHour12)}
                    onChange={(next) =>
                      setDateParts({
                        hour: from12Hour(Number(next), currentPeriod),
                      })
                    }
                    compact
                  />
                </div>
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-muted-foreground">
                    {labels.minute}
                  </span>
                  <Select
                    ariaLabel={labels.minute}
                    options={MINUTES}
                    value={String(currentParts.minute)}
                    onChange={(next) =>
                      setDateParts({ minute: Number(next) })
                    }
                    compact
                  />
                </div>
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-muted-foreground">
                    &nbsp;
                  </span>
                  <Select
                    ariaLabel={locale === "ar" ? "صباحًا أو مساءً" : "AM or PM"}
                    options={periodOptions}
                    value={currentPeriod}
                    onChange={(next) =>
                      setDateParts({
                        hour: from12Hour(currentHour12, next === "PM" ? "PM" : "AM"),
                      })
                    }
                    compact
                  />
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2 border-t border-border pt-3">
                <button
                  type="button"
                  onClick={() => {
                    const current = new Date();
                    const nextParts: DateParts = {
                      year: current.getFullYear(),
                      month: current.getMonth() + 1,
                      day: current.getDate(),
                      hour: current.getHours(),
                      minute: current.getMinutes(),
                    };
                    onChange(toLocalValue(nextParts));
                    setViewYear(nextParts.year);
                    setViewMonth(nextParts.month);
                  }}
                  className="cursor-pointer rounded-lg px-2.5 py-1.5 text-sm font-medium text-primary transition-colors hover:bg-primary/10"
                >
                  {labels.now}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!parsed) {
                      onChange(toLocalValue(currentParts));
                    }
                    setOpen(false);
                    buttonRef.current?.focus();
                  }}
                  className="cursor-pointer rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
                >
                  {labels.done}
                </button>
              </div>
            </div>,
            (rootRef.current?.closest("dialog") as HTMLElement | null) ??
              document.body
          )
        : null}
    </div>
  );
}
