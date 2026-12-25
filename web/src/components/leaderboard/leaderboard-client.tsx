"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  Check,
  Loader2,
  LogOut,
  Pencil,
  Trophy,
  UserRound,
  X,
} from "@/components/ui/icons";
import {
  joinLeaderboardAction,
  leaveLeaderboardAction,
  updateLeaderboardNameAction,
  type LeaderboardActionState,
} from "@/lib/actions/leaderboard";
import type { LeaderboardEntry } from "@/lib/leaderboard";
import { getLevelProgress, XP_NAME } from "@/lib/leveling";
import PhiMark from "@/components/ui/phi-mark";
import Odometer from "@/components/ui/odometer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import PaginationControls from "@/components/dashboard/pagination-controls";
import { cn } from "@/lib/utils";

const EMPTY_STATE: LeaderboardActionState = { error: null, success: null };

function PodiumCard({
  entry,
  index,
  youLabel,
  levelTemplate,
}: {
  entry: LeaderboardEntry;
  index: number;
  youLabel: string;
  levelTemplate: string;
}) {
  const progress = getLevelProgress(entry.xp);
  const isFirst = index === 0;
  const orderClass = index === 0 ? "sm:order-2" : index === 1 ? "sm:order-1" : "sm:order-3";

  return (
    <article
      className={cn(
        "flex flex-col items-center gap-2.5 rounded-lg border p-5 text-center transition-colors",
        orderClass,
        isFirst
          ? "border-primary/40 bg-accent/45"
          : "border-border bg-card",
        entry.is_current_user && "ring-1 ring-primary"
      )}
    >
      <span
        className={cn(
          "inline-flex items-center rounded-sm border px-2 py-0.5 text-[0.7rem] font-semibold tabular-nums",
          isFirst
            ? "border-primary/30 bg-primary text-primary-foreground"
            : "border-border bg-muted text-muted-foreground"
        )}
      >
        #{entry.rank}
      </span>

      <span
        className={cn(
          "relative grid place-items-center overflow-hidden rounded-full border bg-muted",
          isFirst ? "size-20 border-primary/40" : "size-16 border-border"
        )}
      >
        {entry.avatar_url ? (
          <Image
            src={entry.avatar_url}
            alt=""
            width={160}
            height={160}
            unoptimized
            className="size-full object-cover"
          />
        ) : (
          <UserRound className="size-1/2 text-muted-foreground" aria-hidden="true" />
        )}
      </span>

      <div className="flex max-w-full flex-wrap items-center justify-center gap-1.5">
        <p className="truncate text-sm font-semibold sm:text-base">{entry.display_name}</p>
        {entry.is_current_user ? (
          <span className="rounded-sm bg-primary/12 px-1.5 py-0.5 text-[0.62rem] font-semibold uppercase tracking-wide text-primary">
            {youLabel}
          </span>
        ) : null}
      </div>

      <p className="text-xs text-muted-foreground">
        {levelTemplate.replace("{level}", String(progress.level))}
      </p>

      <p className="mt-1 flex items-baseline gap-1.5 text-2xl font-semibold tabular-nums tracking-tight">
        <PhiMark className="size-4 text-primary" />
        <Odometer value={entry.xp} durationMs={640} />
        <span className="text-xs font-medium text-muted-foreground">{XP_NAME}</span>
      </p>
    </article>
  );
}

export default function LeaderboardClient({
  entries,
  currentPage,
  pageCount,
  basePath,
  canOptIn,
  optIn,
  displayName,
  xp,
  myRank,
  strings,
}: {
  entries: LeaderboardEntry[];
  total: number;
  currentPage: number;
  pageCount: number;
  basePath: string;
  canOptIn: boolean;
  optIn: boolean;
  displayName: string;
  xp: number;
  myRank: { rank: number; total: number } | null;
  strings: Record<string, string>;
}) {
  const [joinState, joinAction, joining] = useActionState(
    joinLeaderboardAction,
    EMPTY_STATE
  );
  const [leaveState, leaveAction, leaving] = useActionState(
    leaveLeaderboardAction,
    EMPTY_STATE
  );
  const [nameState, nameAction, renaming] = useActionState(
    updateLeaderboardNameAction,
    EMPTY_STATE
  );
  const [name, setName] = useState(displayName);
  const nameDialogRef = useRef<HTMLDialogElement>(null);
  const leaveDialogRef = useRef<HTMLDialogElement>(null);
  const progress = getLevelProgress(xp);
  const showPodium = currentPage === 1;
  const podium = showPodium ? entries.slice(0, 3) : [];
  const rest = showPodium ? entries.slice(3) : entries;
  const message =
    nameState.error ??
    nameState.success ??
    joinState.error ??
    joinState.success ??
    leaveState.error ??
    leaveState.success;
  const isError = Boolean(nameState.error || joinState.error || leaveState.error);

  useEffect(() => {
    if (nameState.success) {
      nameDialogRef.current?.close();
    }
  }, [nameState.success]);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="display-title text-[1.625rem] sm:text-[1.875rem]">
            {strings.title}
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {strings.subtitle}
          </p>
        </div>
        {canOptIn && optIn ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setName(displayName);
                nameDialogRef.current?.showModal();
              }}
              aria-label={strings.rename}
              title={strings.rename}
              className="grid size-9 cursor-pointer place-items-center rounded-md border border-border bg-card text-muted-foreground transition-colors hover:border-foreground/25 hover:text-foreground"
            >
              <Pencil className="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => leaveDialogRef.current?.showModal()}
              aria-label={strings.leave}
              title={strings.leave}
              className="grid size-9 cursor-pointer place-items-center rounded-md border border-border bg-card text-muted-foreground transition-colors hover:border-destructive/40 hover:text-destructive"
            >
              {leaving ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <LogOut className="size-4" aria-hidden="true" />
              )}
            </button>
          </div>
        ) : null}
      </header>

      {strings.note ? (
        <p className="rounded-md border border-border bg-muted/60 px-3.5 py-2 text-xs text-muted-foreground">
          {strings.note}
        </p>
      ) : null}

      {message ? (
        <p
          role={isError ? "alert" : "status"}
          className={cn(
            "flex items-center gap-2 rounded-md border px-3 py-2 text-sm",
            isError
              ? "border-destructive/30 bg-destructive/10 text-destructive"
              : "border-primary/25 bg-accent/50 text-primary"
          )}
        >
          <Check className="size-4" aria-hidden="true" />
          {message}
        </p>
      ) : null}

      {canOptIn ? (
        <section className="rounded-lg border border-border bg-card">
          {optIn ? (
            <div className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  {strings.yourRank}
                </p>
                <p className="mt-0.5 text-xl font-semibold tabular-nums">
                  {myRank ? (
                    <>
                      #<Odometer value={myRank.rank} durationMs={520} />{" "}
                      <span className="text-muted-foreground font-normal">
                        / {myRank.total}
                      </span>
                    </>
                  ) : (
                    strings.notRanked
                  )}
                </p>
              </div>
              <div className="text-end">
                <p className="text-xs font-medium text-muted-foreground">
                  {strings.level.replace("{level}", String(progress.level))}
                </p>
                <p className="mt-0.5 text-xl font-semibold tabular-nums">
                  <Odometer value={progress.xp} durationMs={520} />{" "}
                  <span className="text-xs font-medium text-muted-foreground">
                    {XP_NAME}
                  </span>
                </p>
              </div>
              <div className="w-full">
                <div className="h-1.5 overflow-hidden bg-muted">
                  <div
                    className="h-full bg-primary transition-all duration-700"
                    style={{ width: `${progress.percent}%` }}
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between text-xs font-medium tabular-nums text-muted-foreground">
                  <span>
                    {progress.xp.toLocaleString("en")}{" "}
                    <PhiMark className="inline-block size-3 align-[-0.1em]" />
                  </span>
                  <span>
                    {progress.nextLevelXp.toLocaleString("en")}{" "}
                    <PhiMark className="inline-block size-3 align-[-0.1em]" />
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <form action={joinAction} className="space-y-3 p-4 sm:p-5">
              <div>
                <h2 className="text-sm font-semibold">{strings.join}</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {strings.anonymousHint}
                </p>
              </div>
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
                <div className="min-w-0 flex-1 space-y-1">
                  <label htmlFor="display-name" className="text-xs font-medium">
                    {strings.nameLabel}
                  </label>
                  <Input
                    id="display-name"
                    name="displayName"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    maxLength={40}
                    minLength={2}
                    required
                    placeholder={strings.anonymous ?? "Anonymous Phi"}
                  />
                </div>
                <Button type="submit" className="gap-2" disabled={joining}>
                  {joining ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Trophy className="size-4" aria-hidden="true" />
                  )}
                  {strings.join}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">{strings.nameHint}</p>
            </form>
          )}
        </section>
      ) : null}

      <section aria-label={strings.title} className="space-y-4">
        {entries.length ? (
          <>
            {podium.length ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
                {podium.map((entry, index) => (
                  <PodiumCard
                    key={`${entry.rank}-${entry.display_name}`}
                    entry={entry}
                    index={index}
                    youLabel={strings.you}
                    levelTemplate={strings.level}
                  />
                ))}
              </div>
            ) : null}

            {rest.length ? (
              <ol className="overflow-hidden rounded-lg border border-border bg-card">
                {rest.map((entry, index) => {
                  const entryProgress = getLevelProgress(entry.xp);
                  return (
                    <li
                      key={`${entry.rank}-${entry.display_name}`}
                      className={cn(
                        "flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/50",
                        index !== 0 && "border-t border-border",
                        entry.is_current_user && "bg-accent/40"
                      )}
                    >
                      <span className="w-7 shrink-0 text-center text-xs font-semibold tabular-nums text-muted-foreground">
                        {entry.rank}
                      </span>
                      <span className="relative grid size-8.5 shrink-0 place-items-center overflow-hidden rounded-full border border-border bg-muted">
                        {entry.avatar_url ? (
                          <Image
                            src={entry.avatar_url}
                            alt=""
                            width={34}
                            height={34}
                            unoptimized
                            className="size-full object-cover"
                          />
                        ) : (
                          <UserRound className="size-4 text-muted-foreground" aria-hidden="true" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium">
                            {entry.display_name}
                          </span>
                          {entry.is_current_user ? (
                            <span className="rounded-sm bg-primary/12 px-1.5 py-0.5 text-[0.62rem] font-semibold uppercase text-primary">
                              {strings.you}
                            </span>
                          ) : null}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {strings.level.replace(
                            "{level}",
                            String(entryProgress.level)
                          )}
                        </span>
                      </span>
                      <span className="shrink-0 text-end text-sm font-semibold tabular-nums">
                        {entry.xp.toLocaleString("en")}
                        <span className="ms-1 text-[0.65rem] font-medium uppercase tracking-wide text-muted-foreground">
                          {XP_NAME}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ol>
            ) : null}

            {pageCount > 1 ? (
              <PaginationControls
                basePath={basePath}
                currentPage={currentPage}
                totalPages={pageCount}
              />
            ) : null}
          </>
        ) : (
          <div className="flex flex-col items-center rounded-lg border border-dashed border-border px-6 py-12 text-center">
            <span className="grid size-11 place-items-center rounded-md bg-muted text-muted-foreground">
              <Trophy className="size-5" aria-hidden="true" />
            </span>
            <p className="mt-3 text-sm font-medium">{strings.empty}</p>
          </div>
        )}
      </section>

      <dialog
        ref={nameDialogRef}
        aria-labelledby="rename-leaderboard-title"
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-border bg-card p-0 text-foreground shadow-[var(--shadow-lift)] backdrop:bg-black/45"
        onClick={(event) => {
          if (event.target === event.currentTarget) nameDialogRef.current?.close();
        }}
      >
        <form action={nameAction} className="p-5">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h2 id="rename-leaderboard-title" className="text-base font-semibold">
                {strings.rename}
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {strings.nameHint}
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={strings.close}
              onClick={() => nameDialogRef.current?.close()}
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
          </div>
          <Input
            name="displayName"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={40}
            minLength={2}
            required
            aria-label={strings.nameLabel}
          />
          <div className="mt-4 flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => nameDialogRef.current?.close()}
            >
              {strings.cancel}
            </Button>
            <Button type="submit" className="gap-2" disabled={renaming}>
              {renaming ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Check className="size-4" aria-hidden="true" />
              )}
              {strings.save}
            </Button>
          </div>
        </form>
      </dialog>

      <dialog
        ref={leaveDialogRef}
        aria-labelledby="leave-leaderboard-title"
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-border bg-card p-0 text-foreground shadow-[var(--shadow-lift)] backdrop:bg-black/45"
        onClick={(event) => {
          if (event.target === event.currentTarget) leaveDialogRef.current?.close();
        }}
      >
        <div className="p-5">
          <h2 id="leave-leaderboard-title" className="text-base font-semibold">
            {strings.leaveTitle}
          </h2>
          <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
            {strings.leaveDescription}
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => leaveDialogRef.current?.close()}
            >
              {strings.cancel}
            </Button>
            <form action={leaveAction}>
              <Button
                type="submit"
                variant="destructive"
                className="gap-2"
                disabled={leaving}
                onClick={() => leaveDialogRef.current?.close()}
              >
                {leaving ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <LogOut className="size-4" aria-hidden="true" />
                )}
                {strings.leave}
              </Button>
            </form>
          </div>
        </div>
      </dialog>
    </div>
  );
}
