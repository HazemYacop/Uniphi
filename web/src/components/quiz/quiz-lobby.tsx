"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarClock, LoaderCircle, Timer } from "@/components/ui/icons";
import { Button, buttonVariants } from "@/components/ui/button";
import LocalDateTime from "@/components/ui/local-date-time";
import { apiFetch } from "@/lib/api";

type QuizLobbyProps = {
  quizId: string;
  title: string;
  startAt: string;
  joinWindowMinutes: number;
  durationMinutes: number;
  serverTime: string;
  /** Review mode: the quiz starts 10 seconds from now and stores nothing. */
  simulation?: boolean;
  onSimulationStart?: () => void;
};

function formatCountdown(milliseconds: number) {
  const totalSeconds = Math.ceil(Math.max(0, milliseconds) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}

export default function QuizLobby({
  quizId,
  title,
  startAt,
  joinWindowMinutes,
  durationMinutes,
  serverTime,
  simulation = false,
  onSimulationStart,
}: QuizLobbyProps) {
  const router = useRouter();
  const [now, setNow] = useState(() => Date.parse(serverTime));
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const startsAtMs = Date.parse(startAt);
  const joinClosesAtMs = startsAtMs + joinWindowMinutes * 60_000;
  const isBeforeStart = now < startsAtMs;
  const isJoinWindowOpen = now >= startsAtMs && now < joinClosesAtMs;
  const isJoinWindowClosed = now >= joinClosesAtMs;
  const countdownTarget = isBeforeStart ? startsAtMs : joinClosesAtMs;
  const countdownLabel = isJoinWindowClosed
    ? "Join window closed"
    : isBeforeStart
      ? "Quiz starts in"
      : "Join window closes in";
  useEffect(() => {
    let serverBase = Date.parse(serverTime);
    let clientBase = performance.now();
    let cancelled = false;
    let intervalId: number | null = null;
    const isActive = () =>
      document.visibilityState === "visible" && document.hasFocus();
    const tick = () => setNow(serverBase + performance.now() - clientBase);
    const stopTicking = () => {
      if (intervalId !== null) {
        window.clearInterval(intervalId);
        intervalId = null;
      }
    };
    const startTicking = () => {
      if (cancelled || intervalId !== null || !isActive()) return;
      tick();
      intervalId = window.setInterval(tick, 1000);
    };
    const onVisibility = () => {
      if (isActive()) startTicking();
      else stopTicking();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", startTicking);
    window.addEventListener("blur", stopTicking);
    startTicking();

    const requestStartedAt = performance.now();
    void fetch("/api/server-time", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error("Could not synchronize the quiz clock.");
        }
        const result = (await response.json()) as { serverTime?: string };
        const requestFinishedAt = performance.now();
        const serverTimeMs = Date.parse(result.serverTime ?? "");
        if (!Number.isFinite(serverTimeMs)) {
          throw new Error("The server returned an invalid time.");
        }
        if (cancelled) return;
        serverBase =
          serverTimeMs + (requestFinishedAt - requestStartedAt) / 2;
        clientBase = (requestStartedAt + requestFinishedAt) / 2;
        setNow(serverBase + performance.now() - clientBase);
      })
      .catch((clockError: unknown) => {
        console.error("Could not synchronize the quiz lobby clock.", clockError);
      });

    return () => {
      cancelled = true;
      stopTicking();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", startTicking);
      window.removeEventListener("blur", stopTicking);
    };
  }, [serverTime]);

  async function startAttempt() {
    if (simulation) {
      onSimulationStart?.();
      return;
    }
    setStarting(true);
    setError(null);
    try {
      const response = await apiFetch(`/api/quizzes/${quizId}/start`, {
        method: "POST",
      });
      const result = (await response.json()) as {
        attemptId?: string;
        submittedAt?: string | null;
        error?: string;
      };
      if (!response.ok || !result.attemptId) {
        const messages: Record<string, string> = {
          quiz_not_started: "The quiz has not started yet.",
          join_window_closed: "The quiz entry window has closed.",
          active_attempt_exists:
            "You already have another quiz attempt in progress.",
          profile_incomplete: "Complete your student profile before starting.",
          not_enrolled:
            "You are not in this quiz class. Join the class first, then try again.",
          quiz_unavailable: "This quiz is not available for your account.",
        };
        throw new Error(
          messages[result.error ?? ""] ??
            result.error ??
            "Could not start this quiz."
        );
      }

      const nextPath = result.submittedAt
        ? `/quiz/${quizId}/submitted?attemptId=${result.attemptId}`
        : `/quiz/${quizId}/take`;
      router.replace(nextPath);
    } catch (startError) {
      setError(
        startError instanceof Error
          ? startError.message
          : "Could not start this quiz."
      );
      setStarting(false);
    }
  }

  return (
    <section className="mx-auto max-w-3xl rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-8">
      <p className="text-sm font-medium text-primary">Quiz lobby</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
        {title}
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Scheduled for <LocalDateTime value={startAt} /> (your local time).
      </p>
      <div className="mt-7 grid gap-3 sm:grid-cols-2">
        <div className="flex items-start gap-3 rounded-2xl border border-border p-4">
          <CalendarClock className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="text-sm font-medium">{countdownLabel}</p>
            {isJoinWindowClosed ? (
              <p className="mt-1 text-lg font-semibold">Entry is closed</p>
            ) : (
              <p
                className="mt-1 font-mono text-2xl font-semibold tabular-nums"
                aria-live="polite"
              >
                {formatCountdown(countdownTarget - now)}
              </p>
            )}
            <p className="mt-1 text-xs text-muted-foreground">
              All times are based on the server schedule.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3 rounded-2xl border border-border p-4">
          <Timer className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="text-sm font-medium">Attempt duration</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">
              {durationMinutes} min
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Your timer begins when the server starts your attempt.
            </p>
          </div>
        </div>
      </div>

      {error ? (
        <p
          role="alert"
          className="mt-5 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      ) : null}

      {simulation ? (
        <p className="mt-5 rounded-xl border border-primary/30 bg-primary/[0.06] p-3 text-sm leading-6 text-foreground">
          Review mode. Nothing from this preview is saved.
        </p>
      ) : null}

      <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
        {simulation ? (
          <Button
            type="button"
            variant="outline"
            className="h-11"
            onClick={() => window.close()}
          >
            Close preview
          </Button>
        ) : (
          <Link
            href="/student/quizzes"
            className={buttonVariants({ variant: "outline", className: "h-11" })}
          >
            Back to quizzes
          </Link>
        )}
        <Button
          type="button"
          className="h-11 gap-2"
          disabled={!isJoinWindowOpen || starting}
          onClick={() => void startAttempt()}
        >
          {starting ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : null}
          {starting
            ? "Starting attempt..."
            : isBeforeStart
              ? "Quiz has not started"
              : isJoinWindowOpen
                ? "Start quiz"
                : "Join window closed"}
        </Button>
      </div>
    </section>
  );
}
