"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  LoaderCircle,
  Send,
  Timer,
} from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import type { AttemptEventType } from "@/lib/anticheat/attempt-events";
import ExpandableImage from "@/components/quiz/expandable-image";
import { apiFetch } from "@/lib/api";

type QuizOption = { id: string; text: string; imageUrl: string | null };
type QuizQuestion = {
  id: string;
  text: string;
  points: number;
  imageUrl: string | null;
  options: QuizOption[];
};

type QuizAttemptProps = {
  attemptId: string;
  quizId: string;
  title: string;
  endsAt: string;
  serverTime: string;
  questions: QuizQuestion[];
  initialAnswers: Record<string, string>;
  onePerPage: boolean;
  /** Review mode: same screens as a real attempt, but nothing is saved. */
  simulation?: boolean;
  onSimulationSubmit?: (answers: Record<string, string>) => void;
};

type AnswerStatus = "saving" | "saved" | "error";
type QueuedAttemptEvent = {
  type: AttemptEventType;
  details: Record<string, string | number | boolean>;
};

const EVENT_BATCH_SIZE = 20;
// One failed request (slow network, brief server busy) must not lose an
// answer. Retries are short because an attempt is usually still live.
const ANSWER_SAVE_MAX_TRIES = 5;
const ANSWER_SAVE_RETRY_DELAYS_MS = [500, 1200, 2500, 4000];
// Activity events are queued locally and also flushed by beacon on page hide, so a
// longer interval only delays when they reach the server; nothing is dropped.
const EVENT_FLUSH_INTERVAL_MS = 30_000;
// The deadline only changes when an instructor grants extra time, and the client always
// re-syncs before auto-submitting, so a slower poll never cuts an attempt short.
const DEADLINE_SYNC_INTERVAL_MS = 180_000;
// Window focus fires constantly during an exam; don't turn each one into a request.
const FOCUS_SYNC_MIN_GAP_MS = 60_000;

function formatTime(milliseconds: number) {
  const totalSeconds = Math.ceil(Math.max(0, milliseconds) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}

function QuizCountdown({
  endsAt,
  serverTime,
  onExpire,
  onRemainingChange,
}: {
  endsAt: string;
  serverTime: string;
  onExpire: () => void;
  onRemainingChange: (remainingMs: number) => void;
}) {
  const [remainingMs, setRemainingMs] = useState(() =>
    Math.max(0, Date.parse(endsAt) - Date.parse(serverTime))
  );
  const onExpireRef = useRef(onExpire);
  const expiredEndsAtRef = useRef<string | null>(null);

  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  useEffect(() => {
    const serverBase = Date.parse(serverTime);
    const clientBase = performance.now();
    const updateRemaining = () => {
      const currentServerEstimate =
        serverBase + (performance.now() - clientBase);
      const nextRemainingMs = Math.max(
        0,
        Date.parse(endsAt) - currentServerEstimate
      );
      setRemainingMs(nextRemainingMs);
      onRemainingChange(nextRemainingMs);

      if (nextRemainingMs <= 0 && expiredEndsAtRef.current !== endsAt) {
        expiredEndsAtRef.current = endsAt;
        onExpireRef.current();
      }
    };

    updateRemaining();
    const intervalId = window.setInterval(updateRemaining, 1000);
    return () => window.clearInterval(intervalId);
  }, [endsAt, onRemainingChange, serverTime]);

  return (
    <div
      role="timer"
      aria-label={`Time remaining: ${formatTime(remainingMs)}`}
      className={`flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2 font-mono text-lg font-semibold tabular-nums ${
        remainingMs <= 60_000
          ? "border-destructive/30 bg-destructive/10 text-destructive"
          : "border-border bg-card"
      }`}
    >
      <Timer className="size-4" aria-hidden="true" />
      {formatTime(remainingMs)}
    </div>
  );
}

export default function QuizAttempt({
  attemptId,
  quizId,
  title,
  endsAt,
  serverTime,
  questions,
  initialAnswers,
  onePerPage,
  simulation = false,
  onSimulationSubmit,
}: QuizAttemptProps) {
  const router = useRouter();
  const confirmationRef = useRef<HTMLDialogElement>(null);
  const pendingSaves = useRef(new Map<string, Promise<void>>());
  const questionShownAt = useRef(new Map<string, number>());
  const pendingEvents = useRef<QueuedAttemptEvent[]>([]);
  const eventFlushInFlight = useRef(false);
  const submittingRef = useRef(false);
  const deadlineSyncInFlight = useRef(false);
  const remainingMsRef = useRef(
    Math.max(0, Date.parse(endsAt) - Date.parse(serverTime))
  );
  const [deadline, setDeadline] = useState({ endsAt, serverTime });
  const [answers, setAnswers] = useState(initialAnswers);
  const [answerStatuses, setAnswerStatuses] = useState<
    Record<string, AnswerStatus>
  >(() =>
    Object.fromEntries(
      Object.keys(initialAnswers).map((questionId) => [questionId, "saved"])
    )
  );
  const [timeExpired, setTimeExpired] = useState(
    () => Date.parse(endsAt) <= Date.parse(serverTime)
  );
  const [currentIndex, setCurrentIndex] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [eventLogWarning, setEventLogWarning] = useState(false);
  const [deadlineSyncWarning, setDeadlineSyncWarning] = useState(false);
  const [screenShielded, setScreenShielded] = useState(false);

  useEffect(() => {
    if (simulation) return;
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
        const adjustedServerTime = new Date(
          serverTimeMs + (requestFinishedAt - requestStartedAt) / 2
        ).toISOString();
        setDeadline((current) => ({
          ...current,
          serverTime: adjustedServerTime,
        }));
      })
      .catch((error: unknown) => {
        console.error("Could not synchronize the initial quiz clock.", error);
        setDeadlineSyncWarning(true);
      });
  }, [simulation]);

  const syncDeadline = useCallback(
    async (): Promise<{ endsAt: string; serverTime: string } | null> => {
    if (simulation) return null;
    try {
      const response = await apiFetch(`/api/attempts/${attemptId}/deadline`, {
        cache: "no-store",
      });
      const result = (await response.json()) as {
        error?: string;
        endsAt?: string;
        submittedAt?: string | null;
        serverTime?: string;
      };
      if (!response.ok || !result.endsAt || !result.serverTime) {
        throw new Error(result.error ?? "Could not sync the attempt deadline.");
      }
      if (result.submittedAt) {
        router.replace(
          `/quiz/${quizId}/submitted?attemptId=${encodeURIComponent(attemptId)}`
        );
        return null;
      }
      setDeadline({ endsAt: result.endsAt, serverTime: result.serverTime });
      setDeadlineSyncWarning(false);
      return { endsAt: result.endsAt, serverTime: result.serverTime };
    } catch {
      setDeadlineSyncWarning(true);
      return null;
    }
    },
    [attemptId, quizId, router, simulation]
  );

  useEffect(() => {
    if (simulation) return;
    let lastFocusSyncAt = performance.now();
    const onFocus = () => {
      const now = performance.now();
      if (now - lastFocusSyncAt < FOCUS_SYNC_MIN_GAP_MS) {
        return;
      }
      lastFocusSyncAt = now;
      void syncDeadline();
    };
    let intervalId: number | undefined;
    const initialSyncId = window.setTimeout(() => {
      void syncDeadline();
      intervalId = window.setInterval(
        syncDeadline,
        DEADLINE_SYNC_INTERVAL_MS
      );
    }, Math.random() * DEADLINE_SYNC_INTERVAL_MS);
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearTimeout(initialSyncId);
      if (intervalId !== undefined) {
        window.clearInterval(intervalId);
      }
      window.removeEventListener("focus", onFocus);
    };
  }, [simulation, syncDeadline]);

  useEffect(() => {
    if (simulation) return;
    const endpoint = `/api/attempts/${attemptId}/events`;
    const flushEvents = (useBeacon = false) => {
      if (useBeacon) {
        while (pendingEvents.current.length) {
          const batch = pendingEvents.current.splice(0, EVENT_BATCH_SIZE);
          void apiFetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ events: batch }),
            keepalive: true,
          }).catch(() => {
            setEventLogWarning(true);
          });
        }
        return;
      }

      if (eventFlushInFlight.current || !pendingEvents.current.length) {
        return;
      }
      const batch = pendingEvents.current.splice(0, EVENT_BATCH_SIZE);
      eventFlushInFlight.current = true;
      void apiFetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ events: batch }),
        keepalive: true,
      })
        .then((response) => {
          if (!response.ok && response.status !== 409) {
            setEventLogWarning(true);
          }
        })
        .catch(() => {
          setEventLogWarning(true);
        })
        .finally(() => {
          eventFlushInFlight.current = false;
        });
    };
    const sendEvent = (
      type: AttemptEventType,
      details: Record<string, string | number | boolean> = {},
      onPageHide = false
    ) => {
      pendingEvents.current.push({ type, details });
      if (onPageHide) {
        flushEvents(true);
        return;
      }
    };

    const flushIntervalId = window.setInterval(
      () => flushEvents(),
      EVENT_FLUSH_INTERVAL_MS
    );
    let hiddenAt: number | null = null;
    const onVisibilityChange = () => {
      if (document.hidden) {
        hiddenAt = performance.now();
        sendEvent("tab_hidden");
        showShield();
      } else {
        const durationMs =
          hiddenAt === null
            ? 0
            : Math.round(performance.now() - hiddenAt);
        hiddenAt = null;
        sendEvent("tab_visible", { hiddenDurationMs: durationMs });
        hideShield();
      }
    };
    // Screen-capture shield: browsers cannot switch off Windows shortcuts,
    // so hide the quiz while the snipping tool or a capture key is active.
    let shieldTimer: number | undefined;
    const showShield = () => {
      if (shieldTimer !== undefined) {
        window.clearTimeout(shieldTimer);
        shieldTimer = undefined;
      }
      setScreenShielded(true);
    };
    const hideShield = () => {
      if (shieldTimer !== undefined) {
        window.clearTimeout(shieldTimer);
        shieldTimer = undefined;
      }
      setScreenShielded(false);
    };
    const shieldFor = (durationMs: number) => {
      showShield();
      shieldTimer = window.setTimeout(() => {
        shieldTimer = undefined;
        setScreenShielded(false);
      }, durationMs);
    };
    let lastPrintShieldAt = 0;
    const shieldCaptureKey = () => {
      const now = performance.now();
      if (now - lastPrintShieldAt < 500) return;
      lastPrintShieldAt = now;
      shieldFor(2500);
    };
    const onBlur = () => {
      sendEvent("window_blur");
      showShield();
    };
    const onFocus = () => {
      sendEvent("window_focus");
      hideShield();
    };
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) {
        sendEvent("fullscreen_exit");
      }
    };
    const onPageHide = (event: PageTransitionEvent) =>
      sendEvent("page_hide", { persisted: event.persisted }, true);
    const onBeforePrint = () =>
      sendEvent("shortcut_attempt", { key: "Print" });
    const onOnline = () => sendEvent("online");
    const onOffline = () => sendEvent("offline");
    const onCopy = (event: ClipboardEvent) => {
      event.preventDefault();
      sendEvent("copy_attempt");
    };
    const onPaste = (event: ClipboardEvent) => {
      event.preventDefault();
      sendEvent("paste_attempt");
    };
    const onCut = (event: ClipboardEvent) => {
      event.preventDefault();
      sendEvent("cut_attempt");
    };
    const onContextMenu = (event: MouseEvent) => {
      event.preventDefault();
      sendEvent("context_menu");
    };
    const onDragStart = (event: DragEvent) => {
      event.preventDefault();
      sendEvent("copy_attempt", { method: "drag" });
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const modifierPressed = event.ctrlKey || event.metaKey;
      const developerToolsShortcut =
        (event.ctrlKey &&
          event.shiftKey &&
          ["i", "j", "c", "k"].includes(key)) ||
        (event.metaKey &&
          event.altKey &&
          ["i", "j", "c"].includes(key));
      const isPrintScreenKey =
        event.key === "PrintScreen" || event.code === "PrintScreen";
      const isSnipShortcut =
        key === "s" && event.shiftKey && (event.metaKey || event.ctrlKey);
      const restrictedShortcut =
        event.key === "F12" ||
        isPrintScreenKey ||
        isSnipShortcut ||
        developerToolsShortcut ||
        (modifierPressed && ["c", "v", "x", "p", "s", "u"].includes(key));
      if (restrictedShortcut) {
        event.preventDefault();
        event.stopPropagation();
        if (isPrintScreenKey || isSnipShortcut) {
          shieldCaptureKey();
        }
        sendEvent("shortcut_attempt", {
          key: isSnipShortcut ? "Win/Ctrl+Shift+S" : event.key,
          control: event.ctrlKey,
          meta: event.metaKey,
          shift: event.shiftKey,
          alt: event.altKey,
        });
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key !== "PrintScreen" && event.code !== "PrintScreen") {
        return;
      }
      event.preventDefault();
      shieldCaptureKey();
      sendEvent("shortcut_attempt", {
        key: "PrintScreen",
        control: event.ctrlKey,
        meta: event.metaKey,
        shift: event.shiftKey,
        alt: event.altKey,
      });
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    document.addEventListener("fullscreenchange", onFullscreenChange);
    document.addEventListener("copy", onCopy);
    document.addEventListener("paste", onPaste);
    document.addEventListener("cut", onCut);
    document.addEventListener("contextmenu", onContextMenu);
    document.addEventListener("dragstart", onDragStart);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("beforeprint", onBeforePrint);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    return () => {
      window.clearInterval(flushIntervalId);
      flushEvents(true);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("paste", onPaste);
      document.removeEventListener("cut", onCut);
      document.removeEventListener("contextmenu", onContextMenu);
      document.removeEventListener("dragstart", onDragStart);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("keyup", onKeyUp);
      if (shieldTimer !== undefined) {
        window.clearTimeout(shieldTimer);
      }
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("beforeprint", onBeforePrint);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [attemptId, simulation]);

  useEffect(() => {
    // Record the first time a question is visible. Later re-renders must
    // not reset it; only navigating in one-per-page mode shows a new one.
    if (!onePerPage) {
      for (const question of questions) {
        if (!questionShownAt.current.has(question.id)) {
          questionShownAt.current.set(question.id, performance.now());
        }
      }
      return;
    }
    const question = questions[currentIndex];
    if (question && !questionShownAt.current.has(question.id)) {
      questionShownAt.current.set(question.id, performance.now());
    }
  }, [currentIndex, onePerPage, questions]);

  const submitAttempt = useCallback(
    async (automatic = false) => {
      if (submittingRef.current) {
        return;
      }
      submittingRef.current = true;
      setSubmitting(true);
      setSubmitError(null);
      confirmationRef.current?.close();

      if (simulation) {
        submittingRef.current = false;
        setSubmitting(false);
        onSimulationSubmit?.(answers);
        return;
      }

      // Wait for in-flight saves, then give any failed answer one more chance
      // before blocking the student. A brief network drop must not stop submit.
      await Promise.allSettled([...pendingSaves.current.values()]);
      for (let retryRound = 0; retryRound < 3; retryRound += 1) {
        const failedIds = Object.entries(answerStatuses)
          .filter(([, status]) => status === "error")
          .map(([questionId]) => questionId)
          .filter((questionId) => answers[questionId]);
        if (!failedIds.length) break;
        await Promise.allSettled(
          failedIds.map((questionId) =>
            apiFetch(`/api/attempts/${attemptId}/answer`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              keepalive: true,
              body: JSON.stringify({
                questionId,
                optionId: answers[questionId],
                responseTimeMs: 0,
              }),
            }).then((response) => {
              if (response.ok) {
                setAnswerStatuses((current) => ({ ...current, [questionId]: "saved" }));
                return true;
              }
              return false;
            }).catch(() => false)
          )
        );
        if (retryRound < 2) {
          await new Promise((resolve) => window.setTimeout(resolve, 900));
        }
      }
      if (!automatic) {
        // Re-read statuses after the retry round through a short settle.
        await new Promise((resolve) => window.setTimeout(resolve, 150));
      }

      // When the timer runs out, a pending answer save can make the first submit
      // fail. Retry a couple of times before asking the student to act.
      const maxTries = automatic ? 3 : 1;
      let lastError: unknown = null;
      for (let attemptNumber = 0; attemptNumber < maxTries; attemptNumber += 1) {
        try {
          const response = await apiFetch(`/api/attempts/${attemptId}/submit`, {
            method: "POST",
          });
          const result = (await response.json()) as {
            error?: string;
            attemptId?: string;
          };
          if (!response.ok || !result.attemptId) {
            throw new Error(result.error ?? "Could not submit this quiz.");
          }
          router.replace(
            `/quiz/${quizId}/submitted?attemptId=${result.attemptId}`
          );
          return;
        } catch (error) {
          lastError = error;
          if (attemptNumber < maxTries - 1) {
            await new Promise((resolve) =>
              window.setTimeout(resolve, 1500)
            );
          }
        }
      }

      submittingRef.current = false;
      setSubmitting(false);
      setSubmitError(
        automatic
          ? "Time is up, but your attempt could not be submitted. Retry now."
          : lastError instanceof Error
            ? lastError.message
            : "Could not submit this quiz."
      );
    },
    [
      answerStatuses,
      answers,
      attemptId,
      onSimulationSubmit,
      quizId,
      router,
      simulation,
    ]
  );

  const handleDeadlineReached = useCallback(() => {
    setTimeExpired(true);
    if (simulation) {
      void submitAttempt(true);
      return;
    }
    if (submittingRef.current || deadlineSyncInFlight.current) {
      return;
    }

    deadlineSyncInFlight.current = true;
    void syncDeadline().then((latestDeadline) => {
      deadlineSyncInFlight.current = false;
      if (
        !latestDeadline ||
        Date.parse(latestDeadline.endsAt) <=
          Date.parse(latestDeadline.serverTime)
      ) {
        void submitAttempt(true);
        return;
      }

      setTimeExpired(false);
      const remainingMs = Math.max(
        0,
        Date.parse(latestDeadline.endsAt) - Date.parse(latestDeadline.serverTime)
      );
      window.setTimeout(() => void submitAttempt(true), remainingMs);
    });
  }, [simulation, submitAttempt, syncDeadline]);

  const handleRemainingChange = useCallback((remainingMs: number) => {
    remainingMsRef.current = remainingMs;
  }, []);

  async function saveAnswer(
    questionId: string,
    optionId: string,
    selectedAtMs: number
  ) {
    if (
      pendingSaves.current.has(questionId) ||
      submittingRef.current ||
      (answers[questionId] === optionId &&
        answerStatuses[questionId] !== "error")
    ) {
      return;
    }

    if (simulation) {
      setAnswers((current) => ({ ...current, [questionId]: optionId }));
      setAnswerStatuses((current) => ({ ...current, [questionId]: "saved" }));
      return;
    }

    const shownAt = questionShownAt.current.get(questionId);
    const rawResponseTimeMs =
      shownAt === undefined ? 0 : Math.round(Math.max(0, selectedAtMs - shownAt));
    const responseTimeMs =
      Number.isSafeInteger(rawResponseTimeMs) && rawResponseTimeMs >= 0
        ? rawResponseTimeMs
        : 0;
    questionShownAt.current.set(questionId, selectedAtMs);
    setAnswers((current) => ({ ...current, [questionId]: optionId }));
    setAnswerStatuses((current) => ({ ...current, [questionId]: "saving" }));
    const request = (async () => {
      let lastError: unknown = null;
      for (let tryNumber = 0; tryNumber < ANSWER_SAVE_MAX_TRIES; tryNumber += 1) {
        try {
          const response = await apiFetch(`/api/attempts/${attemptId}/answer`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ questionId, optionId, responseTimeMs }),
          });
          if (response.ok) {
            return;
          }
          const result = (await response.json().catch(() => ({}))) as { error?: string };
          // A 409 here means the attempt has ended: retrying cannot help.
          if (response.status === 409) {
            throw new Error(result.error ?? "This attempt is no longer accepting answers.");
          }
          lastError = new Error(result.error ?? "Could not save your answer.");
        } catch (error) {
          lastError = error;
          if (error instanceof Error && error.message.includes("no longer accepting")) {
            throw error;
          }
        }
        if (tryNumber < ANSWER_SAVE_MAX_TRIES - 1) {
          await new Promise((resolve) =>
            window.setTimeout(resolve, ANSWER_SAVE_RETRY_DELAYS_MS[tryNumber] ?? 1000)
          );
        }
      }
      throw lastError instanceof Error ? lastError : new Error("Could not save your answer.");
    })();

    pendingSaves.current.set(questionId, request);
    try {
      await request;
      setAnswerStatuses((current) => ({ ...current, [questionId]: "saved" }));
    } catch {
      setAnswerStatuses((current) => ({ ...current, [questionId]: "error" }));
    } finally {
      pendingSaves.current.delete(questionId);
    }
  }

  const visibleQuestions = onePerPage
    ? questions.slice(currentIndex, currentIndex + 1)
    : questions;
  const answeredCount = questions.filter((question) => answers[question.id]).length;
  const currentQuestion = questions[currentIndex];

  return (
    <div className="quiz-attempt-shell pb-10">
      {screenShielded ? (
        <div
          role="status"
          aria-live="assertive"
          className="fixed inset-0 z-[100] grid place-items-center bg-background p-6 text-center"
        >
          <div className="max-w-sm space-y-2">
            <p className="text-base font-semibold">Quiz content is hidden</p>
            <p className="text-sm text-muted-foreground">
              Screenshots are not allowed. Return focus to this window to continue.
            </p>
          </div>
        </div>
      ) : null}
      <header className="fixed inset-x-0 top-0 z-30 border-b border-border bg-background/95 shadow-sm backdrop-blur">
        <div className="mx-auto flex min-h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="min-w-0">
            <p className="flex items-center gap-2 truncate text-xs text-muted-foreground">
              {simulation ? "Review mode · nothing is saved" : "Quiz attempt"}
            </p>
            <h1 className="truncate text-sm font-semibold sm:text-base">
              {title}
            </h1>
          </div>
          <QuizCountdown
            endsAt={deadline.endsAt}
            serverTime={deadline.serverTime}
            onExpire={handleDeadlineReached}
            onRemainingChange={handleRemainingChange}
          />
        </div>
      </header>

      <section className="mx-auto max-w-3xl px-4 pb-8 pt-24 sm:px-6">
        <p
          role="note"
          className="mb-5 rounded-xl border border-primary/30 bg-primary/[0.06] p-3 text-sm leading-6 text-foreground"
        >
          Complete this quiz independently. Any use of AI tool or consulting others WILL be recorded and flag your account as a &quot;cheater&quot;.
        </p>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            {answeredCount} of {questions.length} answered
          </p>
          {Object.values(answerStatuses).some((status) => status === "saving") ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              Saving answer
            </p>
          ) : null}
        </div>
        {eventLogWarning ? (
          <p
            role="status"
            className="mb-5 rounded-xl border border-primary/30 bg-primary/[0.06] p-3 text-sm text-foreground"
          >
            Some activity events could not be recorded. Your answers are saved
            separately; check your connection.
          </p>
        ) : null}
        {deadlineSyncWarning ? (
          <p
            role="status"
            className="mb-5 rounded-xl border border-primary/30 bg-primary/[0.06] p-3 text-sm text-foreground"
          >
            The timer could not check for instructor updates. Reconnect to sync
            any extra time granted.
          </p>
        ) : null}

        <div className="space-y-5">
          {visibleQuestions.map((question, visibleIndex) => {
            const questionNumber = onePerPage
              ? currentIndex + 1
              : visibleIndex + 1;
            return (
            <article
              key={question.id}
              className="select-none rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-7"
            >
              <div className="flex items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-sm font-semibold tabular-nums">
                  {questionNumber}
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-lg font-semibold leading-7" dir="auto">
                    {question.text || `Image question #${questionNumber}`}
                  </h2>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {question.points} {question.points === 1 ? "point" : "points"}
                  </p>
                  {question.imageUrl ? (
                    <div className="mt-4">
                      <ExpandableImage
                        src={question.imageUrl}
                        alt={`Image for question ${questionNumber}`}
                        expandLabel="Click to enlarge image"
                        closeLabel="Close image"
                      />
                    </div>
                  ) : null}
                </div>
              </div>

              <fieldset className="mt-5 grid gap-2">
                <legend className="sr-only">
                  Select an answer for question {questionNumber}
                </legend>
                {question.options.map((option, optionIndex) => {
                  const isSelected = answers[question.id] === option.id;
                  const isSaving = answerStatuses[question.id] === "saving";
                  return (
                    <label
                      key={option.id}
                      className={`flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${
                        isSelected
                          ? "border-foreground/50 bg-muted"
                          : "border-border hover:bg-muted/60"
                      } ${isSaving ? "cursor-wait opacity-70" : ""}`}
                    >
                      <input
                        type="radio"
                        name={`answer-${question.id}`}
                        value={option.id}
                        checked={isSelected}
                        disabled={isSaving || submitting}
                        onChange={(event) =>
                          void saveAnswer(
                            question.id,
                            option.id,
                            event.timeStamp
                          )
                        }
                        className="mt-1 size-4 shrink-0 cursor-pointer accent-foreground"
                      />
                      <span className="grid size-6 shrink-0 place-items-center rounded-md bg-background text-xs font-semibold">
                        {String.fromCharCode(65 + optionIndex)}
                      </span>
                      <span className="min-w-0 flex-1 space-y-2 text-sm leading-6" dir="auto">
                        {option.text ? <span className="block">{option.text}</span> : null}
                        {option.imageUrl ? (
                          <span className="block">
                            <ExpandableImage
                              src={option.imageUrl}
                              alt={`Option ${
                                String.fromCharCode(65 + optionIndex)
                              } for question ${questionNumber}`}
                              expandLabel="Click to enlarge image"
                              closeLabel="Close image"
                              className="max-h-44 w-full rounded-lg border border-border object-contain sm:max-h-56"
                            />
                          </span>
                        ) : null}
                      </span>
                      {isSelected && answerStatuses[question.id] === "saved" ? (
                        <Check className="mt-1 size-4 shrink-0" aria-label="Saved" />
                      ) : null}
                    </label>
                  );
                })}
              </fieldset>

              {answerStatuses[question.id] === "error" ? (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <p role="alert" className="text-sm text-destructive">
                    Answer not saved. Check your connection and retry.
                  </p>
                  {answers[question.id] ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={(event) =>
                        void saveAnswer(
                          question.id,
                          answers[question.id],
                          event.timeStamp
                        )
                      }
                    >
                      Retry save
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </article>
            );
          })}
        </div>

        {onePerPage && currentQuestion ? (
          <nav
            aria-label="Question navigation"
            className="mt-5 flex items-center justify-between gap-3"
          >
            <Button
              type="button"
              variant="outline"
              className="h-11 gap-2"
              disabled={currentIndex === 0 || submitting}
              onClick={() => setCurrentIndex((index) => Math.max(0, index - 1))}
            >
              <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden="true" />
              Previous
            </Button>
            <span className="text-sm tabular-nums text-muted-foreground">
              {currentIndex + 1} / {questions.length}
            </span>
            <Button
              type="button"
              variant="outline"
              className="h-11 gap-2"
              disabled={currentIndex >= questions.length - 1 || submitting}
              onClick={() =>
                setCurrentIndex((index) =>
                  Math.min(questions.length - 1, index + 1)
                )
              }
            >
              Next
              <ArrowRight className="size-4 rtl:rotate-180" aria-hidden="true" />
            </Button>
          </nav>
        ) : null}

        {submitError ? (
          <p role="alert" className="mt-5 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
            {submitError}
          </p>
        ) : null}

        <div className="mt-7 flex justify-end">
          <Button
            type="button"
            className="h-11 gap-2"
            disabled={submitting}
            onClick={() =>
              remainingMsRef.current <= 0
                ? void submitAttempt(true)
                : confirmationRef.current?.showModal()
            }
          >
            {submitting ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="size-4" aria-hidden="true" />
            )}
            {submitting
              ? "Submitting..."
              : timeExpired
                ? "Retry submission"
                : "Submit quiz"}
          </Button>
        </div>
      </section>

      <dialog
        ref={confirmationRef}
        aria-labelledby="submit-quiz-title"
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-border bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/50"
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            confirmationRef.current?.close();
          }
        }}
      >
        <div className="p-5 sm:p-6">
          <h2 id="submit-quiz-title" className="text-lg font-semibold">
            Submit this quiz?
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            You have answered {answeredCount} of {questions.length} questions.
            You cannot change your answers after submitting.
          </p>
          <div className="mt-6 flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => confirmationRef.current?.close()}
            >
              Keep working
            </Button>
            <Button
              type="button"
              className="gap-2"
              disabled={submitting}
              onClick={() => void submitAttempt(false)}
            >
              <Send className="size-4" aria-hidden="true" />
              Submit now
            </Button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
