"use client";

import { useMemo } from "react";
import {
  Award,
  CheckCircle2,
  Lock,
  Trophy,
} from "@/components/ui/icons";
import PhiMark from "@/components/ui/phi-mark";
import Odometer from "@/components/ui/odometer";
import { cn } from "@/lib/utils";

export type GradeTier = "high" | "mid" | "low" | "hidden";

export function getGradeTier(percentage: number | null): GradeTier {
  if (percentage === null) return "hidden";
  if (percentage >= 85) return "high";
  if (percentage >= 60) return "mid";
  return "low";
}

export default function GradeReveal({
  quizTitle,
  score,
  totalPoints,
  percentage,
  scoreVisible,
  pendingLabel,
  congratsLabel,
  goodLabel,
  lowLabel,
  phiEarned,
  phiLabel,
  compact = false,
}: {
  quizTitle: string;
  score: number | null;
  totalPoints: number;
  percentage: number | null;
  scoreVisible: boolean;
  pendingLabel: string;
  congratsLabel: string;
  goodLabel: string;
  lowLabel: string;
  phiEarned?: number | null;
  phiLabel?: string;
  compact?: boolean;
}) {
  const tier = getGradeTier(scoreVisible ? percentage : null);
  const target = score ?? 0;

  const numberFormat = useMemo(
    () => new Intl.NumberFormat("en", { maximumFractionDigits: 2 }),
    []
  );

  if (tier === "hidden") {
    return (
      <section className="rounded-lg border border-border bg-card p-6 text-center sm:p-8">
        <span className="mx-auto grid size-11 place-items-center rounded-md bg-muted text-muted-foreground">
          <Lock className="size-5" aria-hidden="true" />
        </span>
        <h2 className="mt-3 text-lg font-semibold">{quizTitle}</h2>
        <p className="mx-auto mt-1.5 max-w-md text-sm leading-6 text-muted-foreground">
          {pendingLabel}
        </p>
      </section>
    );
  }

  const headline =
    tier === "high" ? congratsLabel : tier === "mid" ? goodLabel : lowLabel;
  const percentageLabel =
    percentage === null ? null : `${numberFormat.format(percentage)}%`;
  const isIntScore = Number.isInteger(target) && Number.isInteger(totalPoints);

  return (
    <section
      className={cn(
        "grade-reveal rounded-lg border text-center",
        tier === "high"
          ? "border-primary/35 bg-accent/35"
          : "border-border bg-card",
        compact ? "p-5" : "p-6 sm:p-8"
      )}
    >
      <span
        className={cn(
          "mx-auto grid place-items-center rounded-md",
          compact ? "size-11" : "size-12",
          tier === "high"
            ? "bg-primary text-primary-foreground"
            : tier === "mid"
              ? "bg-secondary text-primary"
              : "bg-muted text-muted-foreground"
        )}
      >
        {tier === "high" ? (
          <Trophy className="size-6" aria-hidden="true" />
        ) : tier === "mid" ? (
          <Award className="size-6" aria-hidden="true" />
        ) : (
          <CheckCircle2 className="size-6" aria-hidden="true" />
        )}
      </span>

      <p
        className={cn(
          "mt-3 text-xs font-semibold uppercase tracking-[0.06em]",
          tier === "low" ? "text-muted-foreground" : "text-primary"
        )}
      >
        {headline}
      </p>

      <h2
        className={cn(
          "mt-1 font-semibold tracking-tight",
          compact ? "text-lg" : "text-xl sm:text-2xl"
        )}
      >
        {quizTitle}
      </h2>

      <p
        className={cn(
          "mt-3 font-semibold tabular-nums tracking-tight",
          compact ? "text-3xl" : "text-4xl sm:text-5xl",
          tier === "high" ? "text-primary" : "text-foreground"
        )}
      >
        {isIntScore ? (
          <>
            <Odometer value={target} durationMs={520} />
            <span className="text-lg font-medium text-muted-foreground sm:text-xl">
              {" "}
              / <Odometer value={totalPoints} durationMs={520} />
            </span>
          </>
        ) : (
          <>
            {numberFormat.format(Math.round(target * 100) / 100)}
            <span className="text-lg font-medium text-muted-foreground sm:text-xl">
              {" "}
              / {numberFormat.format(totalPoints)}
            </span>
          </>
        )}
      </p>

      {percentageLabel ? (
        <div className="mx-auto mt-4 max-w-xs">
          <div className="h-1.5 overflow-hidden bg-border">
            <div
              className="grade-bar h-full bg-primary"
              style={{ width: `${Math.min(100, Math.max(0, percentage ?? 0))}%` }}
            />
          </div>
          <p className="mt-1.5 text-xs font-medium tabular-nums text-muted-foreground">
            {percentageLabel}
          </p>
        </div>
      ) : null}

      {typeof phiEarned === "number" && phiEarned > 0 && phiLabel ? (
        <p className="mx-auto mt-4 inline-flex items-center gap-1.5 rounded-sm border border-border bg-card px-2.5 py-1 text-xs font-semibold text-foreground">
          <PhiMark className="size-3.5 text-primary" aria-hidden="true" />
          {phiLabel.replace("{phi}", numberFormat.format(phiEarned))}
        </p>
      ) : null}
    </section>
  );
}
