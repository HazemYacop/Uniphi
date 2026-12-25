"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlarmClock, PlayCircle, X } from "@/components/ui/icons";
import { Button, buttonVariants } from "@/components/ui/button";

export type ActiveAttemptInfo = {
  id: string;
  quizId: string;
  quizTitle: string;
  endsAt: string;
};

export default function ActiveAttemptPrompt({
  attempt,
  initialNow,
}: {
  attempt: ActiveAttemptInfo | null;
  initialNow: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [nowMs, setNowMs] = useState(() => Date.parse(initialNow) || 0);

  useEffect(() => {
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!attempt) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const dismissKey = `uniphi_rejoin_cancelled_${attempt.id}`;
    try {
      if (window.localStorage.getItem(dismissKey) === "1") return;
    } catch {
      // localStorage can be blocked; still show the prompt.
    }
    if (!dialog.open) dialog.showModal();
  }, [attempt]);

  if (!attempt) return null;

  function cancel() {
    if (!attempt) return;
    try {
      window.localStorage.setItem(`uniphi_rejoin_cancelled_${attempt.id}`, "1");
    } catch {
      // ignore storage errors
    }
    dialogRef.current?.close();
  }

  const remainingMinutes = Math.max(
    1,
    Math.ceil((Date.parse(attempt.endsAt) - (nowMs || Date.parse(initialNow))) / 60_000)
  );

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="rejoin-attempt-title"
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-primary/40 bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/60"
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) cancel();
      }}
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
            <AlarmClock className="size-5" aria-hidden="true" />
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Close rejoin prompt"
            onClick={cancel}
          >
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>
        <h2 id="rejoin-attempt-title" className="mt-4 text-lg font-semibold">
          You have an active quiz attempt
        </h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          <span className="font-medium text-foreground">{attempt.quizTitle}</span>{" "}
          is still open. About {remainingMinutes} minute
          {remainingMinutes === 1 ? "" : "s"} remain. Rejoin now so you do not
          lose time.
        </p>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={cancel}>
            Cancel
          </Button>
          <Link
            href={`/quiz/${attempt.quizId}/take`}
            className={buttonVariants({ className: "h-11 gap-2 px-5 text-base" })}
            onClick={() => dialogRef.current?.close()}
          >
            <PlayCircle className="size-4" aria-hidden="true" />
            Rejoin quiz
          </Link>
        </div>
      </div>
    </dialog>
  );
}
