"use client";

import { useActionState, useState } from "react";
import { ChevronDown, Loader2 } from "@/components/ui/icons";
import {
  updateNotificationPreferencesAction,
  type NotificationPreferencesState,
} from "@/lib/actions/notifications";
import type { NotificationPreferences } from "@/lib/notifications";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const EMPTY_STATE: NotificationPreferencesState = { error: null, success: null };

export default function NotificationPreferencesPanel({
  preferences,
  role,
}: {
  preferences: NotificationPreferences;
  role: "student" | "instructor";
}) {
  const [state, formAction, pending] = useActionState(
    updateNotificationPreferencesAction,
    EMPTY_STATE
  );
  const [expanded, setExpanded] = useState(false);

  const allRows =
    role === "instructor"
      ? [
          { name: "quizSubmitted", key: "quiz_submitted" as const, label: "New quiz submissions from students" },
          { name: "classJoined", key: "class_joined" as const, label: "Students joining my classes" },
          { name: "newComplaint", key: "new_complaint" as const, label: "New grade complaints from students (off by default)" },
        ]
      : [
          { name: "quizPublished", key: "quiz_published" as const, label: "New quizzes published for my classes" },
          { name: "quizReminder", key: "quiz_reminder" as const, label: "Quiz reminders" },
          { name: "gradeReleased", key: "grade_released" as const, label: "Grades released" },
          { name: "classJoined", key: "class_joined" as const, label: "Class updates" },
        ];

  return (
    <form action={formAction} className="space-y-4">
      <div className="flex items-center justify-between gap-3 md:hidden">
        <p className="text-sm text-muted-foreground">
          Tap to {expanded ? "hide" : "show"} notification preferences
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9 gap-1.5"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
        >
          {expanded ? "Hide" : "Show"}
          <ChevronDown
            className={cn("size-4 transition-transform", expanded && "rotate-180")}
            aria-hidden="true"
          />
        </Button>
      </div>

      <div className={cn("space-y-4", expanded ? "block" : "hidden md:block")}>
        {state.error || state.success ? (
          <p
            role={state.error ? "alert" : "status"}
            className={cn(
              "rounded-xl px-3 py-2 text-sm",
              state.error
                ? "bg-destructive/10 text-destructive"
                : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
            )}
          >
            {state.error ?? state.success}
          </p>
        ) : null}

        <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
          {allRows.map((row) => (
            <li key={row.name}>
              <label className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3.5 text-sm transition-colors hover:bg-muted/40">
                <span className="pe-2 leading-5">{row.label}</span>
                <input
                  type="checkbox"
                  name={row.name}
                  defaultChecked={Boolean(preferences[row.key])}
                  className="size-4 shrink-0 cursor-pointer accent-primary"
                />
              </label>
            </li>
          ))}
        </ul>

        <Button type="submit" className="h-11 w-full gap-2 sm:w-auto" disabled={pending}>
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
          {pending ? "Saving..." : "Save notification preferences"}
        </Button>
      </div>
    </form>
  );
}
