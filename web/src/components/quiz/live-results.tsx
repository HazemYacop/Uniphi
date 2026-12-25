"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Activity, Radio, TrendingUp, Users, CheckCircle2 } from "@/components/ui/icons";
import { Card, CardContent } from "@/components/ui/card";
import Odometer from "@/components/ui/odometer";
import { apiFetch } from "@/lib/api";

export type LiveAnalytics = {
  totalPoints: number;
  attemptCount: number;
  submittedCount: number;
  inProgressCount: number;
  averageScore: number | null;
  averagePercentage: number | null;
  hardestQuestions: Array<{
    id: string;
    text: string | null;
    points: number;
    position: number;
    correctRate: number;
  }>;
};

const numberFormat = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });

function isLiveAnalytics(value: unknown): value is LiveAnalytics {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.attemptCount === "number" &&
    typeof record.submittedCount === "number" &&
    Array.isArray(record.hardestQuestions)
  );
}

function LiveMetric({
  label,
  value,
  detail,
  icon: Icon,
}: {
  label: string;
  value: ReactNode;
  detail?: string;
  icon: typeof Users;
}) {
  return (
    <Card className="premium-card overflow-hidden">
      <CardContent className="p-5">
        <span className="flex items-center justify-between gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          {label}
          <Icon className="size-3.5" aria-hidden="true" />
        </span>
        <p className="mt-2 break-words text-2xl font-semibold tabular-nums">
          {value}
        </p>
        {detail ? (
          <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">
            {detail}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

export default function LiveResults({
  quizId,
  initial,
  started = true,
  stopped = false,
}: {
  quizId: string;
  initial: LiveAnalytics;
  /** False until the quiz has opened: no requests are made before it starts. */
  started?: boolean;
  /** True once the quiz has ended or was cancelled: polling stops for good. */
  stopped?: boolean;
}) {
  const [analytics, setAnalytics] = useState(initial);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const lastSignature = useRef(JSON.stringify(initial));
  const pollingEnabled = started && !stopped;

  useEffect(() => {
    if (!pollingEnabled) return;
    let cancelled = false;

    const refresh = async () => {
      if (document.hidden) return;
      setRefreshing(true);
      try {
        const response = await apiFetch(`/api/quizzes/${quizId}/stats`, {
          cache: "no-store",
        });
        if (!response.ok) throw new Error("stats");
        const data = (await response.json()) as {
          analytics?: unknown;
          serverTime?: string;
        };
        if (cancelled || !isLiveAnalytics(data.analytics)) return;

        const signature = JSON.stringify(data.analytics);
        if (signature !== lastSignature.current) {
          lastSignature.current = signature;
          setAnalytics(data.analytics);
        }
        setLastUpdated(data.serverTime ?? new Date().toISOString());
        setFailed(false);
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        if (!cancelled) setRefreshing(false);
      }
    };

    const isActive = () =>
      document.visibilityState === "visible" && document.hasFocus();
    let interval: number | null = null;
    const stopPolling = () => {
      if (interval !== null) {
        window.clearInterval(interval);
        interval = null;
      }
    };
    const startPolling = () => {
      if (cancelled || interval !== null || !isActive()) return;
      interval = window.setInterval(() => {
        if (isActive()) void refresh();
      }, 10_000);
    };
    const refreshWhenActive = () => {
      if (!isActive()) return;
      startPolling();
      void refresh();
    };
    const handleVisibility = () => {
      if (isActive()) refreshWhenActive();
      else stopPolling();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", refreshWhenActive);
    window.addEventListener("blur", stopPolling);
    startPolling();
    return () => {
      cancelled = true;
      stopPolling();
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", refreshWhenActive);
      window.removeEventListener("blur", stopPolling);
    };
  }, [quizId, pollingEnabled]);

  const average = analytics.averageScore;
  const heading = stopped
    ? "Final statistics"
    : started
      ? "Live statistics"
      : "Waiting to open";
  const statusText = stopped
    ? "Quiz finished — live updates stopped"
    : !started
      ? "Statistics refresh automatically once the quiz opens"
      : failed
        ? "Could not refresh. Retrying in 10 seconds."
        : lastUpdated
          ? `Updated ${new Date(lastUpdated).toLocaleTimeString()}`
          : "Refreshes every 10 seconds";

  return (
    <section aria-label="Live quiz statistics" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="relative flex size-2.5">
            {pollingEnabled ? (
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500/60" />
            ) : null}
            <span
              className={`relative inline-flex size-2.5 rounded-full ${
                pollingEnabled ? "bg-emerald-500" : "bg-muted-foreground/60"
              }`}
            />
          </span>
          <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            {heading}
          </h2>
        </div>
        <p
          className="flex items-center gap-1.5 text-xs text-muted-foreground"
          aria-live="polite"
        >
          {refreshing ? (
            <Radio className="size-3.5 animate-pulse text-emerald-600" aria-hidden="true" />
          ) : (
            <Activity className="size-3.5" aria-hidden="true" />
          )}
          {statusText}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <LiveMetric
          label="Attempts"
          value={<Odometer value={analytics.attemptCount} durationMs={520} />}
          detail={`${analytics.inProgressCount} in progress`}
          icon={Users}
        />
        <LiveMetric
          label="Submitted"
          value={
            <>
              <Odometer value={analytics.submittedCount} durationMs={520} />
              <span className="mx-1 text-muted-foreground">/</span>
              <Odometer value={analytics.attemptCount} durationMs={520} />
            </>
          }
          detail={
            analytics.attemptCount
              ? `${Math.round(
                  (analytics.submittedCount / Math.max(1, analytics.attemptCount)) * 100
                )}% complete`
              : started
                ? "Waiting for students"
                : "No attempts until the quiz opens"
          }
          icon={CheckCircle2}
        />
        <LiveMetric
          label="Average score"
          value={
            average === null ? (
              "—"
            ) : (
              <>
                <Odometer value={average} durationMs={520} />
                <span className="mx-1 text-muted-foreground">/</span>
                <Odometer value={analytics.totalPoints} durationMs={520} />
              </>
            )
          }
          detail={
            analytics.averagePercentage === null
              ? "No submitted scores yet"
              : `${numberFormat.format(analytics.averagePercentage)}% average`
          }
          icon={TrendingUp}
        />
        <LiveMetric
          label="Hardest question"
          value={
            analytics.hardestQuestions[0] ? (
              <>
                <Odometer
                  value={analytics.hardestQuestions[0].correctRate}
                  durationMs={520}
                />
                <span className="ms-1">% correct</span>
              </>
            ) : (
              "—"
            )
          }
          detail={
            analytics.hardestQuestions[0]
              ? analytics.hardestQuestions[0].text ||
                `Image question #${Math.floor(analytics.hardestQuestions[0].position) + 1}`
              : "Available after submissions"
          }
          icon={Activity}
        />
      </div>
    </section>
  );
}
